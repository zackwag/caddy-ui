import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { serve } from './fixtures/server.mjs';

// Test servers bind to loopback, which production refuses.
vi.mock('../src/outboundDestination.js', () => ({ resolveOutboundDestination: async url => ({ url: new URL(url) }) }));
vi.mock('../src/middleware/auth.js', () => ({ browserSessionId: () => 'central-session' }));

const { federationMiddleware } = await import('../src/middleware/federation.js');
const { remoteSessions } = await import('../src/remoteSessions.js');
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

const TOKEN = 'cuf_' + 'a'.repeat(43);

const servers = [];
afterEach(async () => {
    for (const s of servers.splice(0)) {
        await s.close();
    }
});

async function startRemote(handler) {
    const s = await serve(app => {
        app.post('/api/federation/sessions', (_req, res) => res.json({ token: TOKEN, instanceId: signingInTo, expiresAt: new Date(Date.now() + 60_000).toISOString() }));
        handler(app);
    });
    servers.push(s);
    return s;
}

// Signs this browser session in to the instance, whose remote approves everything.
let signingInTo;
async function signIn(instance) {
    signingInTo = instance.remoteInstanceId || 'default';
    const url = new URL(remoteSessions.start({ sessionId: 'central-session', instance, client: 'http://central.example' }));
    await remoteSessions.finish({ sessionId: 'central-session', state: url.searchParams.get('state'), code: 'code' });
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

describe('federationMiddleware', () => {
    beforeEach(async () => {
        await writeFile(process.env.INSTANCES_PATH, JSON.stringify([]));
        await instances.loadInstances();
        remoteSessions.endSession('central-session');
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
        const instance = { id: 'remote-1', backendUrl: remote.url, remoteInstanceId: 'prod' };
        await signIn(instance);
        const central = await startCentral(instance);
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
        const instance = { id: 'remote-chain', backendUrl: remote.url, remoteInstanceId: 'default' };
        await signIn(instance);
        const central = await startCentral(instance);
        expect((await (await fetch(central.url + '/api/status')).json()).via).toBe(BACKEND_ID);
        const forwarded = await fetch(central.url + '/api/status', { headers: { [FEDERATION_HEADER]: 'another-backend' } });
        expect(forwarded.status).toBe(508);
        expect((await forwarded.json()).code).toBe('REMOTE_LOOP');
    });

    it('proxies the same path and query when mounted on a route', async () => {
        const remote = await startRemote(app => {
            app.get('/api/metrics/raw', (req, res) => res.json({ url: req.originalUrl }));
        });
        const instance = { id: 'remote-route', backendUrl: remote.url, remoteInstanceId: 'default' };
        await signIn(instance);
        const central = await serve(app => {
            const select = (req, _res, next) => {
                req.instance = instance;
                next();
            };
            app.get('/api/metrics/raw', select, federationMiddleware);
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
        const instance = { id: 'remote-2', backendUrl: remote.url, remoteInstanceId: 'default' };
        await signIn(instance);
        const central = await startCentral(instance);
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
        const instance = { id: 'remote-3', backendUrl: remote.url, remoteInstanceId: '' };
        await signIn(instance);
        const central = await startCentral(instance);
        const res = await fetch(central.url + '/api/logs/stream');
        expect(res.headers.get('content-type')).toContain('text/event-stream');
        const text = await res.text();
        expect(text).toContain('data: line1');
        expect(text).toContain('data: line2');
    });

    it('returns REMOTE_UNAVAILABLE when remote is down', async () => {
        const remote = await startRemote(() => {});
        const instance = { id: 'remote-down', backendUrl: remote.url, remoteInstanceId: '' };
        await signIn(instance);
        await remote.close();
        const central = await startCentral(instance);
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(502);
        expect((await res.json()).code).toBe('REMOTE_UNAVAILABLE');
    });

    it('asks for a sign-in when this browser session has none for the remote', async () => {
        const remote = await startRemote(app => {
            app.get('/api/status', (_req, res) => res.json({ ok: true }));
        });
        const central = await startCentral({
            id: 'no-token', backendUrl: remote.url, remoteInstanceId: '',
        });
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(403);
        expect((await res.json()).code).toBe('REMOTE_SIGN_IN_REQUIRED');
    });

    it('forgets a session the remote ended and asks for a sign-in', async () => {
        let ended = true;
        const remote = await startRemote(app => {
            app.get('/api/status', (_req, res) => (ended ? res.status(401).json({ error: 'Unauthorized' }) : res.json({ ok: true })));
        });
        const instance = { id: 'remote-401', backendUrl: remote.url, remoteInstanceId: '' };
        await signIn(instance);
        const central = await startCentral(instance);
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(403);
        expect((await res.json()).code).toBe('REMOTE_SIGN_IN_REQUIRED');
        ended = false;
        expect((await fetch(central.url + '/api/status')).status).toBe(403);
    });

    it('passes on a compressed response readably', async () => {
        const remote = await startRemote(app => {
            app.get('/api/caddyfile', (_req, res) => res.set({ 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', ETag: '"v1"' })
                .end(gzipSync(JSON.stringify({ content: 'example.com' }))));
        });
        const instance = { id: 'remote-gzip', backendUrl: remote.url, remoteInstanceId: '' };
        await signIn(instance);
        const central = await startCentral(instance);
        const res = await fetch(central.url + '/api/caddyfile');
        expect(await res.json()).toEqual({ content: 'example.com' });
        expect(res.headers.get('etag')).toBe('"v1"');
    });

    it('passes on the version an edit is based on, but not the browser\'s cookies', async () => {
        const remote = await startRemote(app => {
            app.put('/api/caddyfile', (req, res) => res.json({ ifMatch: req.get('If-Match'), cookie: req.get('Cookie') ?? null }));
        });
        const instance = { id: 'remote-if-match', backendUrl: remote.url, remoteInstanceId: '' };
        await signIn(instance);
        const central = await startCentral(instance);
        const res = await fetch(central.url + '/api/caddyfile', { method: 'PUT', body: 'example.com', headers: { 'Content-Type': 'text/plain', 'If-Match': '"v1"', Cookie: 'session=secret' } });
        expect(await res.json()).toEqual({ ifMatch: '"v1"', cookie: null });
    });

    it('keeps the session when the remote refuses one request', async () => {
        const remote = await startRemote(app => {
            app.get('/api/status', (_req, res) => res.status(403).json({ code: 'FORBIDDEN' }));
            app.get('/api/routes', (_req, res) => res.json([]));
        });
        const instance = { id: 'remote-403', backendUrl: remote.url, remoteInstanceId: '' };
        await signIn(instance);
        const central = await startCentral(instance);
        const res = await fetch(central.url + '/api/status');
        expect(res.status).toBe(502);
        expect((await res.json()).code).toBe('REMOTE_AUTH_FAILED');
        expect((await fetch(central.url + '/api/routes')).status).toBe(200);
    });
});
