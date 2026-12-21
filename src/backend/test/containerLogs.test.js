import { EventEmitter } from 'node:events';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { serve } from './fixtures/server.mjs';

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('child_process', () => ({ spawn }));
import logsRouter from '../src/routes/logs.js';

const instance = { id: 'test', containerName: 'caddy', logSource: 'container', logPath: '/var/log/caddy/access.log' };
const stamp = (second, text) => `2026-11-16T07:24:0${second}.000000000Z ${text}`;
const missing = 'Error response from daemon: No such container: caddy\n';

let server;
let url;
beforeAll(async () => {
    server = await serve(app => {
        app.use('/api/logs', (req, _res, next) => { req.instance = instance; next(); }, logsRouter);
    });
    url = server.url + '/api/logs';
});
afterAll(() => server.close());
beforeEach(() => spawn.mockReset());

function dockerWrites({ stdout = [], stderr = [], code = 0 }) {
    spawn.mockImplementation(() => {
        const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn() });
        setImmediate(() => {
            stdout.forEach(chunk => child.stdout.emit('data', Buffer.from(chunk)));
            stderr.forEach(chunk => child.stderr.emit('data', Buffer.from(chunk)));
            child.emit('close', code);
        });
        return child;
    });
}
const events = async () => (await (await fetch(url + '/stream')).text()).trim().split('\n\n').filter(Boolean).map(event => JSON.parse(event.slice(6)));

describe('container output snapshots', () => {
    it('interleaves stdout and stderr in the order Caddy wrote them', async () => {
        dockerWrites({
            stdout: [`${stamp(1, 'access one')}\n${stamp(3, 'access two\r')}\n`],
            stderr: [`${stamp(0, 'started')}\n${stamp(2, 'warning')}\n${stamp(4, '')}\n`],
        });
        const response = await fetch(url);
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ lines: ['started', 'access one', 'warning', 'access two'] });
        expect(spawn).toHaveBeenCalledWith('docker', ['logs', '--timestamps', '--tail', '200', '--', 'caddy'], { shell: false });
    });

    it.each([
        ['a missing container', missing, 503, 'LOG_SOURCE_UNAVAILABLE'],
        ['an unreadable logging driver', 'Error response from daemon: configured logging driver does not support reading\n', 500, 'LOG_READ_FAILED'],
    ])('reports %s', async (_name, stderr, status, code) => {
        dockerWrites({ stderr: [stderr], code: 1 });
        const response = await fetch(url);
        expect(response.status).toBe(status);
        expect((await response.json()).code).toBe(code);
    });
});

describe("hiding caddy/ui's own requests", () => {
    const own = stamp(2, '{"logger":"admin.api","headers":{"User-Agent":["caddy-ui"]}}');

    it('reads further back so the snapshot still has its lines', async () => {
        dockerWrites({ stderr: [`${stamp(1, 'kept')}\n${own}\n`] });
        expect(await (await fetch(url + '?excludeOwn=true')).json()).toEqual({ lines: ['kept'] });
        expect(spawn.mock.calls[0][1]).toContain('2000');
    });

    it('applies to live lines', async () => {
        dockerWrites({ stderr: [`${own}\n${stamp(3, 'kept')}\n`] });
        const response = await fetch(url + '/stream?excludeOwn=true');
        expect(await response.text()).toBe('data: {"line":"kept"}\n\n');
    });
});

describe('live container output', () => {
    it('sends lines from both streams, joining split chunks', async () => {
        const line = stamp(1, 'from stderr') + '\n';
        dockerWrites({ stdout: [stamp(0, 'from stdout') + '\n'], stderr: [line.slice(0, 12), line.slice(12)] });
        expect(await events()).toEqual([{ line: 'from stdout' }, { line: 'from stderr' }]);
        expect(spawn).toHaveBeenCalledWith('docker', ['logs', '--timestamps', '--tail', '0', '--follow', '--', 'caddy'], { shell: false });
    });

    it("reports Docker's own errors without sending them as log lines", async () => {
        dockerWrites({ stderr: [missing], code: 1 });
        expect(await events()).toEqual([expect.objectContaining({ code: 'LOG_SOURCE_UNAVAILABLE' })]);
    });

    it('does not mistake a logged message for the reason the stream failed', async () => {
        dockerWrites({ stderr: [stamp(0, 'upstream is not running') + '\n'], code: 1 });
        expect(await events()).toEqual([{ line: 'upstream is not running' }, expect.objectContaining({ code: 'LOG_STREAM_ERROR' })]);
    });
});
