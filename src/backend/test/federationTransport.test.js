import { afterEach, describe, expect, it, vi } from 'vitest';
import { serve } from './fixtures/server.mjs';

// Test servers bind to loopback, which production refuses: only those are let through.
const allowed = vi.hoisted(() => new Set());
vi.mock('../src/outboundDestination.js', async (importOriginal) => {
    const { resolveOutboundDestination } = await importOriginal();
    return { resolveOutboundDestination: async url => (allowed.has(new URL(url).origin) ? { url: new URL(url) } : resolveOutboundDestination(url)) };
});

const { federationFetch } = await import('../src/federationTransport.js');

const servers = [];
afterEach(async () => {
    for (const s of servers.splice(0)) {
        await s.close();
    }
});

async function fakeRemote(handler) {
    const s = await serve(handler);
    servers.push(s);
    allowed.add(s.url);
    return s;
}

describe('federationFetch', () => {
    it('sends Bearer token and forwards method/path', async () => {
        const remote = await fakeRemote(app => {
            app.get('/api/status', (req, res) => {
                res.json({ auth: req.headers.authorization, ok: true });
            });
        });
        const result = await federationFetch(remote.url, '/status', { token: 'cui_test' });
        expect(result.status).toBe(200);
        const data = await result.json();
        expect(data.auth).toBe('Bearer cui_test');
        expect(data.ok).toBe(true);
    });

    it('forwards query parameters', async () => {
        const remote = await fakeRemote(app => {
            app.get('/api/routes', (req, res) => {
                res.json({ filter: req.query.filter });
            });
        });
        const result = await federationFetch(remote.url, '/routes?filter=srv0', { token: 'cui_test' });
        expect((await result.json()).filter).toBe('srv0');
    });

    it('forwards POST body', async () => {
        const remote = await fakeRemote(app => {
            app.post('/api/caddyfile', (req, res) => {
                res.json({ received: req.body });
            });
        });
        const result = await federationFetch(remote.url, '/caddyfile', {
            token: 'cui_test',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: 'test' }),
        });
        expect((await result.json()).received).toEqual({ content: 'test' });
    });

    it('sends X-Instance-Id when remoteInstanceId is provided', async () => {
        const remote = await fakeRemote(app => {
            app.get('/api/status', (req, res) => {
                res.json({ instanceId: req.headers['x-instance-id'] });
            });
        });
        const result = await federationFetch(remote.url, '/status', {
            token: 'cui_test',
            remoteInstanceId: 'prod-caddy',
        });
        expect((await result.json()).instanceId).toBe('prod-caddy');
    });

    it.each(['http://127.0.0.1:3001', 'ftp://remote.example.com', 'not-a-url'])('refuses %s without contacting it', async url => {
        await expect(federationFetch(url, '/status', { token: 'x' })).rejects.toMatchObject({ code: 'REMOTE_UNAVAILABLE' });
    });

    it('ignores trailing slashes in the backend URL, however many', async () => {
        const remote = await fakeRemote(app => {
            app.get('/api/status', (_req, res) => res.json({ ok: true }));
        });
        expect((await federationFetch(remote.url + '/'.repeat(100_000), '/status')).status).toBe(200);
    });

    it('throws REMOTE_UNAVAILABLE on connection failure', async () => {
        allowed.add('http://127.0.0.1:1');
        try {
            await federationFetch('http://127.0.0.1:1', '/status', { token: 'x' });
            expect.unreachable('should have thrown');
        } catch (err) {
            expect(err.code).toBe('REMOTE_UNAVAILABLE');
        }
    });

    it('throws REMOTE_AUTH_FAILED on 401', async () => {
        const remote = await fakeRemote(app => {
            app.get('/api/status', (req, res) => res.status(401).json({ error: 'Unauthorized' }));
        });
        try {
            await federationFetch(remote.url, '/status', { token: 'bad' });
            expect.unreachable('should have thrown');
        } catch (err) {
            expect(err.code).toBe('REMOTE_AUTH_FAILED');
        }
    });

    it('throws REMOTE_AUTH_FAILED on 403', async () => {
        const remote = await fakeRemote(app => {
            app.get('/api/status', (req, res) => res.status(403).json({ error: 'Forbidden' }));
        });
        try {
            await federationFetch(remote.url, '/status', { token: 'bad' });
            expect.unreachable('should have thrown');
        } catch (err) {
            expect(err.code).toBe('REMOTE_AUTH_FAILED');
        }
    });
});
