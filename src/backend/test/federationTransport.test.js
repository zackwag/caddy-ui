import { afterEach, describe, expect, it } from 'vitest';
import { resolveBackendDestination, federationFetch } from '../src/federationTransport.js';
import { serve } from './fixtures/server.mjs';

const servers = [];
afterEach(async () => {
    for (const s of servers.splice(0)) {
        await s.close();
    }
});

async function fakeRemote(handler) {
    const s = await serve(handler);
    servers.push(s);
    return s;
}

describe('resolveBackendDestination', () => {
    it('rejects loopback addresses', async () => {
        await expect(resolveBackendDestination('http://127.0.0.1:3001')).rejects.toThrow();
    });

    it('rejects non-http schemes', async () => {
        await expect(resolveBackendDestination('ftp://remote.example.com')).rejects.toThrow();
    });

    it('rejects invalid URLs', async () => {
        await expect(resolveBackendDestination('not-a-url')).rejects.toThrow();
    });

    it('strips trailing slashes from the URL, however many', async () => {
        expect((await resolveBackendDestination('http://10.0.0.2:3001///')).url).toBe('http://10.0.0.2:3001');
        expect((await resolveBackendDestination('http://10.0.0.2:3001' + '/'.repeat(100_000) + 'x/')).url).toBe('http://10.0.0.2:3001' + '/'.repeat(100_000) + 'x');
    });
});

describe('federationFetch', () => {
    it('sends Bearer token and forwards method/path', async () => {
        const remote = await fakeRemote(app => {
            app.get('/api/status', (req, res) => {
                res.json({ auth: req.headers.authorization, ok: true });
            });
        });
        const result = await federationFetch(remote.url, '/status', { token: 'cui_test', _skipSsrfCheck: true });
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
        const result = await federationFetch(remote.url, '/routes?filter=srv0', { token: 'cui_test', _skipSsrfCheck: true });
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
            _skipSsrfCheck: true,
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
            _skipSsrfCheck: true,
        });
        expect((await result.json()).instanceId).toBe('prod-caddy');
    });

    it('throws REMOTE_UNAVAILABLE on connection failure', async () => {
        try {
            await federationFetch('http://127.0.0.1:1', '/status', { token: 'x', _skipSsrfCheck: true });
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
            await federationFetch(remote.url, '/status', { token: 'bad', _skipSsrfCheck: true });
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
            await federationFetch(remote.url, '/status', { token: 'bad', _skipSsrfCheck: true });
            expect.unreachable('should have thrown');
        } catch (err) {
            expect(err.code).toBe('REMOTE_AUTH_FAILED');
        }
    });
});
