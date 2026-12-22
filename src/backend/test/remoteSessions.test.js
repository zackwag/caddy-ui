import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/AppError.js';
import { createRemoteSessions } from '../src/remoteSessions.js';

const REMOTE = { id: 'remote', backendUrl: 'https://remote.example', remoteInstanceId: 'edge' };
const CLIENT = 'https://central.example';

// A remote that issues a session for any code whose verifier matches the challenge it was sent.
function fakeRemote(now = Date.now) {
    const calls = [];
    let challenge;
    let count = 0;
    const fetch = vi.fn(async (backendUrl, path, init) => {
        calls.push({ backendUrl, path, ...init });
        if (path === '/federation/sessions') {
            const { verifier, client } = JSON.parse(init.body);
            const ok = createHash('sha256').update(verifier).digest('base64url') === challenge && client === CLIENT;
            return ok
                ? Response.json({ token: `cuf_${++count}`, instanceId: 'edge', expiresAt: new Date(now() + 3_600_000).toISOString() })
                : Response.json({ code: 'FEDERATION_CODE_INVALID' }, { status: 400 });
        }
        return Response.json({ ok: true });
    });
    return { fetch, calls, authorize: url => {
        const query = new URL(url).searchParams;
        challenge = query.get('challenge');
        return query;
    } };
}

async function signIn(store, remote, sessionId = 'browser-1') {
    const query = remote.authorize(store.start({ sessionId, instance: REMOTE, client: CLIENT }));
    return store.finish({ sessionId, state: query.get('state'), code: 'code' });
}

// The credential a request to the remote carries, or null when a sign-in is asked for instead.
async function sentToken(store, remote, sessionId, instance = REMOTE) {
    try {
        await store.request(sessionId, instance, '/status');
        return remote.calls.at(-1).token;
    } catch (error) {
        expect(error.code).toBe('REMOTE_SIGN_IN_REQUIRED');
        return null;
    }
}

describe('remote sessions', () => {
    it('sends the browser to the remote with a challenge, never the verifier', () => {
        const remote = fakeRemote();
        const url = new URL(createRemoteSessions({ fetch: remote.fetch }).start({ sessionId: 'browser-1', instance: REMOTE, client: CLIENT }));
        expect(url.origin + url.pathname).toBe('https://remote.example/federation/authorize');
        expect(Object.fromEntries(url.searchParams)).toEqual({ client: CLIENT, instance: 'edge', challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), state: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) });
    });

    it('keeps the session for the browser session that signed in, and only that one', async () => {
        const remote = fakeRemote();
        const store = createRemoteSessions({ fetch: remote.fetch });
        expect(await signIn(store, remote)).toBe('remote');
        expect(await sentToken(store, remote, 'browser-1', REMOTE)).toBe('cuf_1');
        expect(await sentToken(store, remote, 'browser-2', REMOTE)).toBeNull();
        expect(await sentToken(store, remote, null, REMOTE)).toBeNull();
    });

    it('lets only the session that started a sign-in finish it, once, within five minutes', async () => {
        let clock = 0;
        const remote = fakeRemote();
        const store = createRemoteSessions({ fetch: remote.fetch, now: () => clock });
        const finish = (state, sessionId = 'browser-1') => store.finish({ sessionId, state, code: 'code' });
        const state = () => remote.authorize(store.start({ sessionId: 'browser-1', instance: REMOTE, client: CLIENT })).get('state');

        const stolen = state();
        await expect(finish(stolen, 'browser-2')).rejects.toMatchObject({ code: 'FEDERATION_CODE_INVALID' });
        await expect(finish(stolen)).rejects.toBeInstanceOf(AppError);
        const replayed = state();
        await finish(replayed);
        await expect(finish(replayed)).rejects.toMatchObject({ code: 'FEDERATION_CODE_INVALID' });
        const late = state();
        clock += 5 * 60 * 1000;
        await expect(finish(late)).rejects.toMatchObject({ code: 'FEDERATION_CODE_INVALID' });
        await expect(finish(undefined)).rejects.toMatchObject({ code: 'FEDERATION_CODE_INVALID' });
    });

    it('refuses a session the remote issued for another instance', async () => {
        const remote = fakeRemote();
        const store = createRemoteSessions({ fetch: remote.fetch });
        const query = remote.authorize(store.start({ sessionId: 'browser-1', instance: { ...REMOTE, remoteInstanceId: '' }, client: CLIENT }));
        expect(query.get('instance')).toBe('default');
        await expect(store.finish({ sessionId: 'browser-1', state: query.get('state'), code: 'code' })).rejects.toMatchObject({ code: 'FEDERATION_CODE_INVALID' });
    });

    it('ends remote sessions when the browser session ends, the instance is removed or a new sign-in replaces one', async () => {
        const remote = fakeRemote();
        const store = createRemoteSessions({ fetch: remote.fetch });
        const revoked = () => remote.calls.filter(call => call.method === 'DELETE').map(call => [call.backendUrl, call.path, call.token]);

        await signIn(store, remote);
        await signIn(store, remote);
        expect(revoked()).toEqual([['https://remote.example', '/federation/sessions/current', 'cuf_1']]);
        store.endSession('browser-1');
        expect(await sentToken(store, remote, 'browser-1', REMOTE)).toBeNull();
        expect(revoked().at(-1)[2]).toBe('cuf_2');

        await signIn(store, remote, 'browser-2');
        store.forgetInstance('remote');
        expect(await sentToken(store, remote, 'browser-2', REMOTE)).toBeNull();
        expect(revoked().at(-1)[2]).toBe('cuf_3');
    });

    it('drops a session once it expires, without asking the remote', async () => {
        let clock = Date.now();
        const remote = fakeRemote(() => clock);
        const store = createRemoteSessions({ fetch: remote.fetch, now: () => clock });
        await signIn(store, remote);
        clock += 3_600_000 - 1;
        expect(await sentToken(store, remote, 'browser-1', REMOTE)).toBe('cuf_1');
        clock += 1;
        expect(await sentToken(store, remote, 'browser-1', REMOTE)).toBeNull();
    });

    it('never sends a session to a backend it wasn\'t issued by', async () => {
        const remote = fakeRemote();
        const store = createRemoteSessions({ fetch: remote.fetch });
        await signIn(store, remote);
        expect(await sentToken(store, remote, 'browser-1', { ...REMOTE, remoteInstanceId: 'other' })).toBeNull();
        await signIn(store, remote);
        expect(await sentToken(store, remote, 'browser-1', { ...REMOTE, backendUrl: 'https://elsewhere.example' })).toBeNull();
        expect(await sentToken(store, remote, 'browser-1', REMOTE)).toBeNull();
        expect(remote.calls.filter(call => call.method === 'DELETE').map(call => [call.backendUrl, call.token]))
            .toEqual([['https://remote.example', 'cuf_1'], ['https://remote.example', 'cuf_2']]);
    });

    it('forgets a session the remote ended, but not one it refused a request for', async () => {
        const remote = fakeRemote();
        const store = createRemoteSessions({ fetch: remote.fetch });
        await signIn(store, remote);
        const refuse = status => remote.fetch.mockRejectedValueOnce(new AppError('REMOTE_AUTH_FAILED', { context: { status } }));
        refuse(403);
        await expect(store.request('browser-1', REMOTE, '/status')).rejects.toMatchObject({ code: 'REMOTE_AUTH_FAILED' });
        expect(await sentToken(store, remote, 'browser-1')).toBe('cuf_1');
        refuse(401);
        await expect(store.request('browser-1', REMOTE, '/status')).rejects.toMatchObject({ code: 'REMOTE_SIGN_IN_REQUIRED' });
        expect(await sentToken(store, remote, 'browser-1')).toBeNull();
    });
});
