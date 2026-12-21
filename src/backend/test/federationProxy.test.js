import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rm, writeFile } from 'node:fs/promises';
import { serve } from './fixtures/server.mjs';

// Skip SSRF checks — test servers bind to 127.0.0.1 which is blocked in production.
vi.mock('../src/federationTransport.js', async (importOriginal) => {
    const original = await importOriginal();
    return {
        ...original,
        federationFetch: (url, path, opts) => original.federationFetch(url, path, { ...opts, _skipSsrfCheck: true }),
    };
});

// What this browser session holds, by instance id. The store has its own tests.
const tokens = vi.hoisted(() => new Map());
vi.mock('../src/remoteSessions.js', () => ({
    centralSessionId: () => 'central-session',
    remoteSessions: { token: (_session, instance) => tokens.get(instance.id) ?? null, forget: (_session, instanceId) => tokens.delete(instanceId) },
}));

const { federationMiddleware } = await import('../src/middleware/federation.js');
const { BACKEND_ID, FEDERATION_HEADER } = await import('../src/federationTransport.js');

const instancesDir = await vi.hoisted(async () => {
    const { mkdtemp } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'caddy-ui-fed-proxy-'));
    process.env.INSTANCES_PATH = join(dir, 'instances.json');
    return dir;
});

const instances = await import('../src/instances.js');

afterAll(async () => {
    await rm(instancesDir, { recursive: true, force: true });
    delete process.env.INSTANCES_PATH;
});

const servers = [];
afterEach(async () => {
    for (const s of servers.splice(0)) {
        await s.close();
    }
});

async function startRemote(handler) {
    const s = await serve(handler);
    servers.push(s);
    return s;
}

async function startCentral(instanceOverride) {
    const s = await serve(app => {
        // Mirror the real mount: federation middleware runs under /api
        app.use('/api', (req, _res, next) => {
            req.instance = instanceOverride;
            next();
        });
        app.use('/api', federationMiddleware);
        app.get('/api/test', (_req, res) => res.json({ local: true }));
        app.put('/api/test', (_req, res) => res.json({ local: true }));
    });
    servers.push(s);
    return s;
}

const TOKEN = 'cuf_' + 'a'.repeat(43);

describe('federationMiddleware', () => {
    beforeEach(async () => {
        await writeFile(process.env.INSTANCES_PATH, JSON.stringify([]));
        await instances.loadInstances();
        tokens.clear();
    });

    it('calls next() for local instances', async () => {
        const central = await startCentral({
            id: 'local', backendUrl: '', remoteInstanceId: '',
        });
        const res = await fetch(central.url + '/api/test');
        expect(res.status).toBe(200);
        expect((await res.json()).local).toBe(true);
    });

    it('proxies GET to remote backend with federation token', async () => {
        const remote = await startRemote(app => {
            app.get('/api/status', (req, res) => {
                res.json({ remote: true, auth: req.headers.authorization, instanceId: req.headers['x-instance-id'] });
            });
        });
        tokens.set('remote-1', TOKEN);
        const central = await startCentral({
            id: 'remote-1', backendUrl: remote.url, remoteInstanceId: 'prod',
        });
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.remote).toBe(true);
        expect(data.auth).toBe('Bearer ' + TOKEN);
        expect(data.instanceId).toBe('prod');
    });

    it('marks forwarded requests and refuses to forward one again', async () => {
        const remote = await startRemote(app => {
            app.get('/api/status', (req, res) => res.json({ via: req.get(FEDERATION_HEADER) }));
        });
        tokens.set('remote-chain', TOKEN);
        const central = await startCentral({ id: 'remote-chain', backendUrl: remote.url, remoteInstanceId: 'default' });
        expect((await (await fetch(central.url + '/api/status')).json()).via).toBe(BACKEND_ID);
        const forwarded = await fetch(central.url + '/api/status', { headers: { [FEDERATION_HEADER]: 'another-backend' } });
        expect(forwarded.status).toBe(508);
        expect((await forwarded.json()).code).toBe('REMOTE_LOOP');
    });

    it('proxies the same path and query when mounted on a route', async () => {
        const remote = await startRemote(app => {
            app.get('/api/metrics/raw', (req, res) => res.json({ url: req.originalUrl }));
        });
        tokens.set('remote-route', TOKEN);
        const central = await serve(app => {
            const instance = (req, _res, next) => {
                req.instance = { id: 'remote-route', backendUrl: remote.url, remoteInstanceId: 'default' };
                next();
            };
            app.get('/api/metrics/raw', instance, federationMiddleware);
        });
        servers.push(central);
        const res = await fetch(central.url + '/api/metrics/raw?instance=remote-route');
        expect(res.status).toBe(200);
        expect((await res.json()).url).toBe('/api/metrics/raw?instance=remote-route');
    });

    it('proxies POST body to remote backend', async () => {
        const remote = await startRemote(app => {
            app.post('/api/caddyfile', (req, res) => res.json({ received: req.body }));
        });
        tokens.set('remote-2', TOKEN);
        const central = await startCentral({
            id: 'remote-2', backendUrl: remote.url, remoteInstanceId: 'default',
        });
        const res = await fetch(central.url + '/api/caddyfile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: 'test' }),
        });
        expect(res.status).toBe(200);
        expect((await res.json()).received).toEqual({ content: 'test' });
    });

    it('pipes SSE streams from remote', async () => {
        const remote = await startRemote(app => {
            app.get('/api/logs/stream', (_req, res) => {
                res.setHeader('Content-Type', 'text/event-stream');
                res.setHeader('Cache-Control', 'no-cache');
                res.write('data: line1\n\n');
                setTimeout(() => { res.write('data: line2\n\n'); res.end(); }, 50);
            });
        });
        tokens.set('remote-3', TOKEN);
        const central = await startCentral({
            id: 'remote-3', backendUrl: remote.url, remoteInstanceId: '',
        });
        const res = await fetch(central.url + '/api/logs/stream');
        expect(res.headers.get('content-type')).toContain('text/event-stream');
        const text = await res.text();
        expect(text).toContain('data: line1');
        expect(text).toContain('data: line2');
    });

    it('returns REMOTE_UNAVAILABLE when remote is down', async () => {
        tokens.set('remote-down', TOKEN);
        const central = await startCentral({
            id: 'remote-down', backendUrl: 'http://127.0.0.1:1', remoteInstanceId: '',
        });
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(502);
        expect((await res.json()).code).toBe('REMOTE_UNAVAILABLE');
    });

    it('asks for a sign-in when this browser session has none for the remote', async () => {
        const remote = await startRemote(app => {
            app.get('/api/status', (_req, res) => res.json({ ok: true }));
        });
        // No token set for this instance
        const central = await startCentral({
            id: 'no-token', backendUrl: remote.url, remoteInstanceId: '',
        });
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(403);
        expect((await res.json()).code).toBe('REMOTE_SIGN_IN_REQUIRED');
    });

    it('forgets a session the remote ended and asks for a sign-in', async () => {
        const remote = await startRemote(app => {
            app.get('/api/status', (_req, res) => res.status(401).json({ error: 'Unauthorized' }));
        });
        tokens.set('remote-401', TOKEN);
        const central = await startCentral({
            id: 'remote-401', backendUrl: remote.url, remoteInstanceId: '',
        });
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(403);
        expect((await res.json()).code).toBe('REMOTE_SIGN_IN_REQUIRED');
        expect(tokens.has('remote-401')).toBe(false);
    });

    it('keeps the session when the remote refuses one request', async () => {
        const remote = await startRemote(app => {
            app.get('/api/status', (_req, res) => res.status(403).json({ code: 'FORBIDDEN' }));
        });
        tokens.set('remote-403', TOKEN);
        const central = await startCentral({ id: 'remote-403', backendUrl: remote.url, remoteInstanceId: '' });
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(502);
        expect((await res.json()).code).toBe('REMOTE_AUTH_FAILED');
        expect(tokens.get('remote-403')).toBe(TOKEN);
    });

    it('forwards query parameters to the remote', async () => {
        const remote = await startRemote(app => {
            app.get('/api/routes', (req, res) => {
                res.json({ filter: req.query.filter });
            });
        });
        tokens.set('remote-qs', TOKEN);
        const central = await startCentral({
            id: 'remote-qs', backendUrl: remote.url, remoteInstanceId: '',
        });
        const res = await fetch(central.url + '/api/routes?filter=srv0');
        expect((await res.json()).filter).toBe('srv0');
    });
});
