import { afterEach, describe, expect, it, vi } from 'vitest';
import { caddyGet } from '../src/caddy.js';
import { isOwnRequest } from '../src/ownRequests.js';

const admin = agent => `{"level":"info","logger":"admin.api","msg":"received request","method":"GET","uri":"/config/","headers":{"Origin":["http://0.0.0.0:2019"],"User-Agent":["${agent}"]}}`;

describe('isOwnRequest', () => {
    it.each([
        ['admin API polling', admin('caddy-ui'), true],
        ['a route check', '{"logger":"http.log.access","request":{"headers":{"User-Agent":["caddy-ui-route-check"],"Accept":["*/*"]}},"status":200}', true],
        ['the console format', `2026/11/16 07:24:38.881\tINFO\tadmin.api\treceived request\t{"method":"GET","headers":{"User-Agent":["caddy-ui"]}}`, true],
        ['another admin client', admin('node'), false],
        ['a similar user agent', admin('caddy-ui-fork'), false],
        ['a message that mentions caddy-ui', '{"msg":"User-Agent caddy-ui"}', false],
    ])('%s', (_name, line, own) => {
        expect(isOwnRequest(line)).toBe(own);
    });
});

describe('admin API requests', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('identify caddy/ui', async () => {
        const fetch = vi.fn(async () => new Response('{}'));
        vi.stubGlobal('fetch', fetch);
        await caddyGet('/config/', 'http://caddy:2019');
        expect(fetch.mock.calls[0][1].headers).toMatchObject({ 'User-Agent': 'caddy-ui', Origin: 'http://0.0.0.0:2019' });
    });
});
