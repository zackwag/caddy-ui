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
    it('refuses a loopback backend without contacting it', async () => {
        const requests = [];
        const remote = await fakeRemote(app => app.use((req, res) => { requests.push(req.url); res.json({}); }));
        allowed.delete(remote.url);
        await expect(federationFetch(remote.url, '/status', { token: 'x' })).rejects.toMatchObject({ code: 'REMOTE_UNAVAILABLE' });
        expect(requests).toEqual([]);
    });

    it.each(['ftp://remote.example.com', 'not-a-url'])('refuses %s', async url => {
        await expect(federationFetch(url, '/status', { token: 'x' })).rejects.toMatchObject({ code: 'REMOTE_UNAVAILABLE' });
    });

    it('ignores trailing slashes in the backend URL, however many', async () => {
        const remote = await fakeRemote(app => {
            app.get('/api/status', (_req, res) => res.json({ ok: true }));
        });
        expect((await federationFetch(remote.url + '/'.repeat(100_000), '/status')).status).toBe(200);
    });
});
