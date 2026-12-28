import { createHash, randomBytes } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseExternalUrls } from '../src/externalUrls.js';
import * as instances from '../src/instances.js';
import { parseOidcConfig } from '../src/oidc.js';
import { authClient, authFixture } from './fixtures/auth.mjs';

const directory = await vi.hoisted(async () => {
    const { mkdtemp } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'caddy-ui-oidc-'));
    process.env.INSTANCES_PATH = join(dir, 'instances.json');
    process.env.AUDIT_LOG_PATH = join(dir, 'audit-log.json');
    return dir;
});
afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
    delete process.env.INSTANCES_PATH;
    delete process.env.AUDIT_LOG_PATH;
});

const ISSUER = 'https://idp.example.com';
const ORIGIN = 'https://ui.example.com';
const env = {
    CADDY_UI_EXTERNAL_URL: `${ORIGIN},http://192.0.2.1:9877`,
    CADDY_UI_OIDC_ISSUER: ISSUER,
    CADDY_UI_OIDC_CLIENT_ID: 'caddy',
    CADDY_UI_OIDC_CLIENT_SECRET: 'client-secret',
    CADDY_UI_OIDC_ALLOWED_USERS: 'alice',
    CADDY_UI_OIDC_ALLOWED_GROUPS: 'admins, ops',
};
const headers = { origin: ORIGIN };
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const fixtures = [];

// The provider, answering the backend's requests in place of the network.
let idp;
beforeEach(() => {
    idp = { idToken: {}, userinfo: { preferred_username: 'alice' }, tokenRequests: [], down: false, refreshToken: 'refresh-1' };
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (input, options) => {
        const url = new URL(input);
        if (url.origin !== ISSUER) {
            return realFetch(input, options);
        }
        if (idp.down) {
            throw new TypeError('fetch failed');
        }
        if (url.pathname === '/.well-known/openid-configuration') {
            return Response.json({ issuer: ISSUER, authorization_endpoint: ISSUER + '/authorize', token_endpoint: ISSUER + '/token',
                userinfo_endpoint: ISSUER + '/userinfo', jwks_uri: ISSUER + '/jwks', scopes_supported: ['openid', 'profile', 'groups'] });
        }
        if (url.pathname === '/userinfo' && idp.userinfoStatus) {
            return new Response(null, { status: idp.userinfoStatus, headers: { 'WWW-Authenticate': 'Bearer error="invalid_token"' } });
        }
        if (url.pathname === '/token') {
            idp.tokenRequests.push(new URLSearchParams(options.body));
            if (idp.refusal) {
                return Response.json({ error: idp.refusal }, { status: 400 });
            }
            await idp.beforeToken?.();
            const now = Math.floor(Date.now() / 1000);
            const claims = { iss: ISSUER, aud: 'caddy', sub: 'subject-1', iat: now, exp: now + 60, nonce: idp.nonce, ...idp.idToken };
            return Response.json({ access_token: 'access', token_type: 'Bearer', refresh_token: idp.refreshToken, id_token: `${encode({ alg: 'RS256' })}.${encode(claims)}.${encode('signature')}` });
        }
        return Response.json({ sub: 'subject-1', ...idp.userinfo });
    });
});
afterEach(async () => {
    vi.unstubAllGlobals();
    for (const f of fixtures.splice(0)) { await f.close(); }
});

async function fixture(options) {
    const f = await authFixture({ env, ...options });
    fixtures.push(f);
    await f.store.initializeAuth('administrator', randomBytes(24).toString('base64url'));
    return { ...f, client: authClient(f.url) };
}
async function start(client) {
    const { status, data } = await client.request('/auth/oidc/authorize', { method: 'POST', headers });
    expect(status).toBe(200);
    const query = new URL(data.url).searchParams;
    idp.nonce = query.get('nonce');
    return query;
}
const finish = (client, query) => client.request('/auth/oidc/callback', { method: 'POST', headers, body: { query } });
async function signIn(client) {
    const query = await start(client);
    return finish(client, `?code=code&state=${query.get('state')}`);
}

describe('OIDC sign-in', () => {
    it('signs an allowed user in and attributes their changes to them', async () => {
        const { client, store } = await fixture();
        const query = await start(client);
        expect(Object.fromEntries(query)).toMatchObject({ client_id: 'caddy', response_type: 'code', code_challenge_method: 'S256',
            scope: 'openid profile groups', redirect_uri: ORIGIN + '/oidc/callback' });
        expect((await client.request('/protected')).status).toBe(401);
        expect((await finish(client, `?code=code&state=${query.get('state')}`)).status).toBe(200);
        expect(idp.tokenRequests[0].get('redirect_uri')).toBe(ORIGIN + '/oidc/callback');
        expect(idp.tokenRequests[0].get('code_verifier')).toBeTruthy();
        const { actor } = (await client.request('/actor')).data;
        expect(actor).toEqual({ type: 'user', id: expect.stringMatching(/^[a-f0-9]{32}$/), name: 'alice' });
        expect(actor.id).not.toBe(store.getAccountId());
        expect((await client.request('/protected', { method: 'PUT', headers })).status).toBe(200);
    });

    it.each([
        ['a group in the user info', { userinfo: { preferred_username: 'bob', groups: ['users', 'ops'] } }, 200],
        ['a group in the ID token', { userinfo: {}, idToken: { groups: ['admins'] } }, 200],
        ['a single group given as text', { userinfo: { groups: 'admins' } }, 200],
        ['nobody it knows', { userinfo: { preferred_username: 'bob', groups: ['users'] } }, 403],
        ['a group named like an allowed user', { userinfo: { preferred_username: 'admins', groups: ['alice'] } }, 403],
        ['no names or groups', { userinfo: {} }, 403],
    ])('decides access for %s', async (_name, answer, status) => {
        const { client } = await fixture();
        Object.assign(idp, answer);
        expect((await signIn(client)).status).toBe(status);
        expect((await client.request('/protected')).status).toBe(status === 200 ? 200 : 401);
    });

    it.each([
        ['another client', { aud: 'other' }],
        ['another issuer', { iss: 'https://evil.example.com' }],
        ['another sign-in', { nonce: 'other' }],
        ['a different user than the user info', { sub: 'subject-2' }],
        ['the past', { exp: 1 }],
    ])('refuses an ID token for %s', async (_name, idToken) => {
        const { client } = await fixture();
        idp.idToken = idToken;
        const result = await signIn(client);
        expect([result.status, result.data.code]).toEqual([400, 'OIDC_FAILED']);
        expect((await client.request('/protected')).status).toBe(401);
    });

    it('finishes only in the browser that started it, once, with its own state', async () => {
        const { client, url } = await fixture();
        const query = `?code=code&state=${(await start(client)).get('state')}`;
        expect((await finish(authClient(url), query)).data.code).toBe('OIDC_FAILED');
        expect((await finish(client, '?code=code&state=other')).data.code).toBe('OIDC_FAILED');
        expect((await finish(client, query)).data.code).toBe('OIDC_FAILED');
        expect(idp.tokenRequests).toEqual([]);
    });

    it('does not sign in when sessions were revoked while the provider answered', async () => {
        const { client, service } = await fixture();
        idp.beforeToken = () => service.sessions.revokeAllSessions();
        expect((await signIn(client)).data.code).toBe('OIDC_FAILED');
        expect((await client.request('/protected')).status).toBe(401);
    });

    it('recovers once an unreachable provider is back', async () => {
        const { client } = await fixture();
        idp.down = true;
        expect((await client.request('/auth/oidc/authorize', { method: 'POST', headers })).data.code).toBe('OIDC_FAILED');
        idp.down = false;
        expect((await signIn(client)).status).toBe(200);
    });

    it('starts only from a configured address', async () => {
        const { client } = await fixture();
        expect((await client.request('/auth/oidc/authorize', { method: 'POST' })).data.code).toBe('EXTERNAL_URL_MISMATCH');
    });

    it('is unavailable until the administrator is enrolled, and without configuration', async () => {
        for (const settings of [env, { CADDY_UI_EXTERNAL_URL: ORIGIN }]) {
            const f = await authFixture({ env: settings });
            fixtures.push(f);
            const client = authClient(f.url);
            expect((await client.request('/auth/status')).data.oidcEnabled).toBe(false);
            expect((await client.request('/auth/oidc/authorize', { method: 'POST', headers })).status).toBe(404);
        }
    });
});

describe('rechecking a signed-in user', () => {
    const MINUTE = 60_000;
    async function signedIn() {
        let clock = Date.now();
        const f = await fixture({ now: () => clock, federationCentrals: ['https://central.example.com'] });
        expect((await signIn(f.client)).status).toBe(200);
        return { ...f, pass: minutes => { clock += minutes * MINUTE; },
            recheck: () => f.service.oidc.recheckSessions(),
            status: async () => (await f.client.request('/protected')).status };
    }

    it('keeps an allowed user signed in, following refresh token rotation', async () => {
        const f = await signedIn();
        idp.refreshToken = 'refresh-2';
        await f.recheck();
        idp.refreshToken = undefined;
        await f.recheck();
        await f.recheck();
        expect(idp.tokenRequests.slice(1).map(request => request.get('refresh_token'))).toEqual(['refresh-1', 'refresh-2', 'refresh-2']);
        expect(await f.status()).toBe(200);
    });

    it.each([
        ['leaves the allow-list', { userinfo: { preferred_username: 'bob', groups: [] } }],
        ['is refused a refresh', { refusal: 'invalid_grant' }],
        ['is unknown to the user info endpoint', { userinfoStatus: 401 }],
    ])('ends the session, its streams and the access it approved when the user %s', async (_name, change) => {
        await writeFile(process.env.INSTANCES_PATH, JSON.stringify([{ id: 'default', name: 'Default', adminUrl: 'http://caddy:2019', configPath: '/etc/caddy/Caddyfile',
            logPath: '/var/log/caddy/access.log', dataPath: '/data/caddy', containerName: 'caddy', serverName: 'srv0' }]));
        await instances.loadInstances();
        const f = await signedIn();
        const stream = await fetch(f.url + '/api/stream', { headers: { cookie: f.client.cookie } });
        const verifier = randomBytes(32).toString('base64url');
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        const request = { client: 'https://central.example.com', instance: 'default', challenge };
        const { data: { code } } = await f.client.request('/federation/codes', { method: 'POST', headers, body: request });
        const { token } = f.federation.redeemCode({ code, verifier, client: request.client });
        const unused = (await f.client.request('/federation/codes', { method: 'POST', headers, body: request })).data.code;
        Object.assign(idp, change);
        await f.recheck();
        expect(await f.status()).toBe(401);
        expect(await stream.text()).toContain('connected');
        expect(f.federation.verify(token)).toBeNull();
        expect(f.federation.redeemCode({ code: unused, verifier, client: request.client })).toBeNull();
    });

    it('allows a provider outage for 15 minutes since its last answer', async () => {
        const f = await signedIn();
        f.pass(5);
        await f.recheck();
        idp.down = true;
        f.pass(14);
        await f.recheck();
        expect(await f.status()).toBe(200);
        f.pass(1);
        await f.recheck();
        expect(await f.status()).toBe(401);
    });

    it('stops asking about sessions that ended or expired', async () => {
        const f = await signedIn();
        await f.client.request('/auth/sessions/current', { method: 'DELETE', headers });
        await f.recheck();
        expect((await signIn(f.client)).status).toBe(200);
        f.pass(24 * 60);
        await f.recheck();
        expect(idp.tokenRequests.filter(request => request.get('grant_type') === 'refresh_token')).toEqual([]);
    });

    it('limits a session it cannot recheck to an hour', async () => {
        idp.refreshToken = undefined;
        const f = await signedIn();
        f.pass(59);
        expect(await f.status()).toBe(200);
        f.pass(1);
        expect(await f.status()).toBe(401);
    });

    it('leaves the local administrator alone', async () => {
        const f = await signedIn();
        const local = authClient(f.url);
        await f.store.updateCredentials('administrator', 'a long enough password');
        await local.request('/auth/sessions', { method: 'POST', headers, body: { username: 'administrator', password: 'a long enough password' } });
        idp.refusal = 'invalid_grant';
        await f.recheck();
        expect((await local.request('/protected')).status).toBe(200);
    });
});

describe('OIDC configuration', () => {
    const parse = changes => {
        const settings = { ...env, ...changes };
        return parseOidcConfig(settings, parseExternalUrls(settings.CADDY_UI_EXTERNAL_URL));
    };

    it('is off when every variable is unset or blank', () => {
        expect(parseOidcConfig({ CADDY_UI_OIDC_ISSUER: ' ' }, [])).toBeNull();
        expect(parse({}).allowedGroups).toEqual(['admins', 'ops']);
        expect(parse({ CADDY_UI_OIDC_EXTRA_SCOPES: 'offline_access, email' }).extraScopes).toEqual(['offline_access', 'email']);
    });

    it.each([
        ['a missing secret', { CADDY_UI_OIDC_CLIENT_SECRET: '' }, /CADDY_UI_OIDC_CLIENT_SECRET/],
        ['no allow-list', { CADDY_UI_OIDC_ALLOWED_USERS: '', CADDY_UI_OIDC_ALLOWED_GROUPS: ' , ' }, /full management access/],
        ['no external URL', { CADDY_UI_EXTERNAL_URL: '' }, /CADDY_UI_EXTERNAL_URL/],
        ['an http issuer', { CADDY_UI_OIDC_ISSUER: 'http://idp.example.com' }, /https/],
        ['an invalid issuer', { CADDY_UI_OIDC_ISSUER: 'idp' }, /https/],
    ])('refuses to start with %s', (_name, changes, message) => {
        expect(() => parse(changes)).toThrow(message);
    });
});
