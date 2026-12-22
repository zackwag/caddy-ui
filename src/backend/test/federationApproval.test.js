import { createHash, randomBytes } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as instances from '../src/instances.js';
import { createRemoteSessions } from '../src/remoteSessions.js';
import { authClient, authFixture } from './fixtures/auth.mjs';

const CENTRAL = 'https://central.example';
const directory = await vi.hoisted(async () => {
    const { mkdtemp } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'caddy-ui-federation-approval-'));
    process.env.INSTANCES_PATH = join(dir, 'instances.json');
    process.env.AUDIT_LOG_PATH = join(dir, 'audit-log.json');
    return dir;
});
const instance = (id, extra = {}) => ({ id, name: id + ' name', adminUrl: 'http://caddy:2019', configPath: '/etc/caddy/Caddyfile',
    logPath: '/var/log/caddy/access.log', dataPath: '/data/caddy', containerName: 'caddy', serverName: 'srv0', ...extra });
beforeEach(async () => {
    await writeFile(process.env.INSTANCES_PATH, JSON.stringify([instance('default'), instance('second'), instance('relay', { backendUrl: 'http://10.0.0.2:3001' })]));
    await instances.loadInstances();
});
const fixtures = [];
afterEach(async () => {
    for (const fixture of fixtures.splice(0)) {
        await fixture.close();
    }
});
afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
    delete process.env.INSTANCES_PATH;
    delete process.env.AUDIT_LOG_PATH;
});

async function signedIn(options) {
    const f = await authFixture({ federationCentrals: [CENTRAL], ...options });
    fixtures.push(f);
    const client = authClient(f.url);
    const password = randomBytes(24).toString('base64url');
    expect((await client.request('/auth/setup', { method: 'POST', body: { username: 'administrator', password } })).status).toBe(200);
    return { ...f, client, password };
}

const pkce = () => {
    const verifier = randomBytes(32).toString('base64url');
    return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

// What the central backend does after the browser brings the code back: no cookies, no CSRF.
const exchange = (url, body) => fetch(url + '/api/federation/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const bearer = (url, token, path, init = {}) => fetch(url + '/api' + path, { ...init, headers: { Authorization: 'Bearer ' + token, ...init.headers } });

async function approve(f, instanceId = 'default') {
    const { verifier, challenge } = pkce();
    const issued = await f.client.request('/federation/codes', { method: 'POST', body: { client: CENTRAL, instance: instanceId, challenge } });
    expect(issued.status).toBe(200);
    const response = await exchange(f.url, { code: issued.data.code, verifier, client: CENTRAL });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    return (await response.json()).token;
}

describe('federation approval on the remote backend', () => {
    it('shows what a trusted central asks for and refuses anyone else', async () => {
        const f = await signedIn();
        expect((await f.client.request(`/federation/request?client=${encodeURIComponent(CENTRAL)}&instance=default`)).data)
            .toEqual({ client: CENTRAL, instance: { id: 'default', name: 'default name' }, hours: 8 });
        const untrusted = await f.client.request('/federation/request?client=https%3A%2F%2Fevil.example&instance=default');
        expect([untrusted.status, untrusted.data.code]).toEqual([403, 'FEDERATION_CLIENT_NOT_ALLOWED']);
        // A remote instance here can't be handed on: that would be a chain.
        expect((await f.client.request(`/federation/request?client=${encodeURIComponent(CENTRAL)}&instance=relay`)).data.code).toBe('INSTANCE_SELECTION_INVALID');
        expect((await fetch(`${f.url}/api/federation/request?client=${encodeURIComponent(CENTRAL)}&instance=default`)).status).toBe(401);
    });

    it('requires the administrator session and its CSRF token to approve', async () => {
        const f = await signedIn();
        const { challenge } = pkce();
        expect((await f.client.request('/federation/codes', { method: 'POST', csrf: false, body: { client: CENTRAL, instance: 'default', challenge } })).status).toBe(403);
        const token = await approve(f);
        expect((await bearer(f.url, token, '/federation/codes', { method: 'POST' })).status).toBe(403);
    });

    it('gives the central one instance, never credentials or application-wide routes, as the administrator', async () => {
        const f = await signedIn();
        const token = await approve(f);
        expect(await (await bearer(f.url, token, '/status')).json()).toEqual({ instanceId: 'default' });
        expect((await bearer(f.url, token, '/status', { headers: { 'X-Instance-Id': 'second' } })).status).toBe(403);
        expect((await bearer(f.url, token, '/protected', { method: 'PUT' })).status).toBe(200);
        expect((await bearer(f.url, token, '/application', { method: 'PUT' })).status).toBe(403);
        expect((await bearer(f.url, token, '/auth/tokens')).status).toBe(401);
        const { actor } = await (await bearer(f.url, token, '/actor')).json();
        expect(actor).toMatchObject({ type: 'user', name: 'administrator' });
    });

    it('records an approval refused for its challenge as a failure', async () => {
        const f = await signedIn();
        const refused = await f.client.request('/federation/codes', { method: 'POST', body: { client: CENTRAL, instance: 'default', challenge: 'short' } });
        expect(refused.status).toBe(400);
        const { listAuditEvents } = await import('../src/auditLog.js');
        expect(listAuditEvents(() => null)[0]).toMatchObject({ action: 'federation.approve', outcome: 'failure' });
    });

    it('redeems each code once and only with its verifier', async () => {
        const f = await signedIn();
        const { verifier, challenge } = pkce();
        const { code } = (await f.client.request('/federation/codes', { method: 'POST', body: { client: CENTRAL, instance: 'default', challenge } })).data;
        const stolen = await exchange(f.url, { code, verifier: pkce().verifier, client: CENTRAL });
        expect([stolen.status, (await stolen.json()).code]).toEqual([400, 'FEDERATION_CODE_INVALID']);
        expect((await exchange(f.url, { code, verifier, client: CENTRAL })).status).toBe(400);
    });

    it('ends a session when the central signs out, or when the administrator changes how they sign in', async () => {
        const f = await signedIn();
        const first = await approve(f);
        expect((await bearer(f.url, first, '/federation/sessions/current', { method: 'DELETE' })).status).toBe(200);
        expect((await bearer(f.url, first, '/status')).status).toBe(401);
        const second = await approve(f);
        f.service.sessions.revokeAllSessions();
        expect((await bearer(f.url, second, '/status')).status).toBe(401);
    });

    it('starts a central sign-in to a remote instance from the browser\'s origin, and finishes it in the same session', async () => {
        const exchanged = [];
        const remotes = createRemoteSessions({ fetch: async (backendUrl, path, init) => {
            exchanged.push({ backendUrl, path, body: JSON.parse(init.body) });
            return Response.json({ token: 'cuf_' + 'r'.repeat(43), instanceId: 'default', expiresAt: new Date(Date.now() + 60_000).toISOString() });
        } });
        const f = await signedIn({ remotes });
        const origin = { Origin: f.url, 'Sec-Fetch-Site': 'same-origin' };
        expect((await f.client.request('/federation/authorize', { method: 'POST', body: { instance: 'default' }, headers: origin })).data.code).toBe('INSTANCE_SELECTION_INVALID');
        const started = await f.client.request('/federation/authorize', { method: 'POST', body: { instance: 'relay' }, headers: origin });
        const url = new URL(started.data.url);
        expect(url.origin + url.pathname).toBe('http://10.0.0.2:3001/federation/authorize');
        expect(url.searchParams.get('client')).toBe(f.url);

        const other = authClient(f.url);
        expect((await other.request('/auth/sessions', { method: 'POST', body: { username: 'administrator', password: f.password } })).status).toBe(200);
        const stolen = await other.request('/federation/callback', { method: 'POST', body: { state: url.searchParams.get('state'), code: 'code' } });
        expect([stolen.status, stolen.data.code]).toEqual([400, 'FEDERATION_CODE_INVALID']);
        expect(exchanged).toEqual([]);

        const again = new URL((await f.client.request('/federation/authorize', { method: 'POST', body: { instance: 'relay' }, headers: origin })).data.url);
        const finished = await f.client.request('/federation/callback', { method: 'POST', body: { state: again.searchParams.get('state'), code: 'code' } });
        expect(finished.data).toEqual({ instanceId: 'relay' });
        expect(exchanged).toEqual([{ backendUrl: 'http://10.0.0.2:3001', path: '/federation/sessions', body: { code: 'code', verifier: expect.any(String), client: f.url } }]);
    });

    it('ends a central\'s open streams when its session is revoked or the administrator changes how they sign in', async () => {
        const f = await signedIn();
        // Resolves true once the stream closes, false if it's still open after a second.
        const closes = async response => {
            const reader = response.body.getReader();
            expect(new TextDecoder().decode((await reader.read()).value)).toContain('connected');
            const timeout = new Promise(resolve => setTimeout(() => resolve(false), 1000));
            const drained = (async () => {
                while (!(await reader.read()).done) {
                    // Keeps reading until the server ends the response.
                }
                return true;
            })();
            return Promise.race([drained, timeout]).finally(() => reader.cancel().catch(() => {}));
        };

        const first = await approve(f);
        const stream = await bearer(f.url, first, '/stream');
        const closed = closes(stream);
        expect((await bearer(f.url, first, '/federation/sessions/current', { method: 'DELETE' })).status).toBe(200);
        expect(await closed).toBe(true);

        const second = await approve(f);
        const other = await bearer(f.url, second, '/stream');
        const otherClosed = closes(other);
        f.service.sessions.revokeAllSessions();
        expect(await otherClosed).toBe(true);
    });
});
