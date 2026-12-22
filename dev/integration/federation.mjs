import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { DRIFT_CHECK_INTERVAL_MS } from '../../src/backend/src/configDrift.js';
import { FEDERATION_TIMEOUT_MS } from '../../src/backend/src/federationTransport.js';
import { UPSTREAM_CHECK_INTERVAL_MS } from '../../src/backend/src/upstreamChecks.js';
import { forward, useTestStack } from './stack.mjs';

// The central backend refuses loopback destinations, so it reaches the remote
// over this host's own private address.
function privateAddress() {
    const address = Object.values(networkInterfaces()).flat().find(entry => entry.family === 'IPv4' && !entry.internal)?.address;
    assert.ok(address, 'Federation tests need a non-loopback IPv4 address');
    return address;
}

async function signIn(stack) {
    const context = await fetch(stack.url + '/api/auth/csrf');
    const cookie = context.headers.getSetCookie().at(-1).split(';')[0];
    const csrf = (await context.json()).csrfToken;
    const login = await fetch(stack.url + '/api/auth/sessions', { method: 'POST',
        headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' }, body: JSON.stringify(stack.credentials) });
    assert.equal(login.status, 200);
    return login.headers.getSetCookie().at(-1).split(';')[0];
}

// Reads an event stream until `match` appears, or fails after `timeoutMs`.
async function streamUntil(response, match, timeoutMs) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const deadline = Date.now() + timeoutMs;
    try {
        while (!match.test(text)) {
            const remaining = deadline - Date.now();
            assert.ok(remaining > 0, `Stream ended without ${match}: ${text.slice(-500)}`);
            const chunk = await Promise.race([reader.read(), delay(remaining).then(() => ({ timeout: true }))]);
            assert.ok(!chunk.timeout, `Timed out waiting for ${match}: ${text.slice(-500)}`);
            assert.ok(!chunk.done, `Stream closed before ${match}: ${text.slice(-500)}`);
            text += decoder.decode(chunk.value, { stream: true });
        }
    } finally {
        await reader.cancel().catch(() => {});
    }
    return text;
}

const CENTRAL_ORIGIN = 'https://central.test';
// What a browser at the central's origin sends with every write.
const BROWSER = { Origin: CENTRAL_ORIGIN, 'Sec-Fetch-Site': 'same-origin' };

// The PKCE pair a central backend keeps to itself.
function pkce() {
    const verifier = randomBytes(32).toString('base64url');
    return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

// The whole sign-in, with the remote's approval page reduced to its two requests:
// the central starts it, the administrator approves on the remote, the central finishes it.
async function signInToRemote(central, remote, instanceId, request = central.api) {
    const started = await request('/federation/authorize', { method: 'POST', body: { instance: instanceId }, headers: BROWSER });
    assert.equal(started.status, 200, JSON.stringify(started.data));
    const query = new URL(started.data.url).searchParams;
    assert.equal(query.get('client'), CENTRAL_ORIGIN);
    const shown = await remote.api(`/federation/request?client=${encodeURIComponent(query.get('client'))}&instance=${query.get('instance')}`);
    assert.equal(shown.status, 200, JSON.stringify(shown.data));
    const approved = await remote.api('/federation/codes', { method: 'POST', body: { client: query.get('client'), instance: query.get('instance'), challenge: query.get('challenge') } });
    assert.equal(approved.status, 200, JSON.stringify(approved.data));
    return request('/federation/callback', { method: 'POST', body: { state: query.get('state'), code: approved.data.code }, headers: BROWSER });
}

// A second browser signed in to the same caddy/ui: its own cookie, CSRF token and remote sessions.
async function browserSession(stack) {
    const cookie = await signIn(stack);
    const csrf = (await (await fetch(stack.url + '/api/auth/csrf', { headers: { Cookie: cookie } })).json()).csrfToken;
    return {
        cookie,
        async request(path, { method = 'GET', body, instanceId = 'default', headers = {} } = {}) {
            const response = await fetch(stack.url + '/api' + path, { method,
                headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'X-Instance-Id': instanceId, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
                ...(body ? { body: JSON.stringify(body) } : {}) });
            return { status: response.status, data: response.headers.get('content-type')?.includes('json') ? await response.json() : await response.text() };
        },
    };
}

test('a central caddy/ui manages a remote instance once an administrator approves it there', { timeout: 180000 }, async t => {
    const remote = await useTestStack(t, { environment: { CADDY_UI_FEDERATION_CENTRALS: CENTRAL_ORIGIN } });
    // Public metrics on the central must not extend to the remote it manages.
    const central = await useTestStack(t, { environment: { CADDY_UI_PUBLIC_METRICS: 'true' } });
    const remoteCaddy = remote.instances.get('alpha');
    const centralCaddy = central.instances.get('alpha');

    // A federation session, redeemed here as a central backend would, reaches its
    // instance's routes but none of the application-wide ones, so it can't repoint
    // its instance at another file or container, and never credentials.
    const { verifier, challenge } = pkce();
    const code = (await remote.api('/federation/codes', { method: 'POST', body: { client: CENTRAL_ORIGIN, instance: 'default', challenge } })).data.code;
    const redeemed = await fetch(remote.url + '/api/federation/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, verifier, client: CENTRAL_ORIGIN }) });
    assert.equal(redeemed.status, 200);
    const { token } = await redeemed.json();
    const bearer = (path, { method = 'GET', body } = {}) => fetch(remote.url + '/api' + path, { method,
        headers: { Authorization: 'Bearer ' + token, 'X-Instance-Id': 'default', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
    for (const [method, path, body] of [
        ['GET', '/instances'], ['PUT', '/instances/default', { configPath: '/etc/passwd' }], ['POST', '/instances', { name: 'Added' }],
        ['GET', '/settings'], ['GET', '/custom-themes'], ['GET', '/notifications/config'], ['GET', '/audit'], ['GET', '/logs/app'],
        ['POST', '/federation/codes', { client: CENTRAL_ORIGIN, instance: 'default', challenge }],
    ]) {
        const response = await bearer(path, { method, body });
        assert.equal(response.status, 403, `${method} ${path}`);
        assert.equal((await response.json()).code, 'FORBIDDEN', `${method} ${path}`);
    }
    assert.equal((await remote.api('/instances')).data[0].configPath, remoteCaddy.instance.configPath);
    assert.equal((await bearer('/caddyfile')).status, 200);
    assert.equal((await bearer('/auth/tokens')).status, 401);
    assert.equal((await bearer('/federation/sessions/current', { method: 'DELETE' })).status, 200);
    assert.equal((await bearer('/caddyfile')).status, 401);

    const backendUrl = remote.url.replace('127.0.0.1', privateAddress());
    const self = await central.api('/instances', { method: 'POST', body: {
        name: 'Itself', backendUrl: central.url.replace('127.0.0.1', privateAddress()), remoteInstanceId: 'default',
    } });
    assert.equal(self.status, 508, 'A backend URL that leads back to this backend is refused');
    assert.equal(self.data.code, 'REMOTE_LOOP');
    const enrolled = await central.api('/instances', { method: 'POST', body: { name: 'Remote', backendUrl, remoteInstanceId: 'default' } });
    assert.equal(enrolled.status, 201, JSON.stringify(enrolled.data));
    const id = enrolled.data.id;

    // Nothing reaches the remote until this browser session signs in to it.
    assert.deepEqual((await central.api('/instances/status')).data.find(status => status.id === id), { id, online: false, remote: true, signInRequired: true });
    const early = await central.api('/caddyfile', { instanceId: id });
    assert.equal(early.status, 403);
    assert.equal(early.data.code, 'REMOTE_SIGN_IN_REQUIRED');
    assert.deepEqual((await signInToRemote(central, remote, id)).data, { instanceId: id });
    assert.deepEqual((await central.api('/instances/status')).data.find(status => status.id === id), { id, online: true, remote: true });
    assert.ok((await remote.api('/audit')).data.events.some(event => event.action === 'federation.approve' && event.details?.client === CENTRAL_ORIGIN));

    // A remote that stops answering can't hold up everyone's status.
    const held = new Set();
    let silent = false;
    const relay = createHttpServer((req, res) => (silent ? held.add(res) : forward(req, res, remote.url)));
    await new Promise(resolve => relay.listen(0, '0.0.0.0', resolve));
    t.after(() => new Promise(resolve => {
        relay.close(resolve);
        relay.closeAllConnections();
    }));
    const relayed = await central.api('/instances', { method: 'POST', body: { name: 'Relayed', backendUrl: `http://${privateAddress()}:${relay.address().port}` } });
    assert.equal(relayed.status, 201, JSON.stringify(relayed.data));
    assert.deepEqual((await signInToRemote(central, remote, relayed.data.id)).data, { instanceId: relayed.data.id });
    silent = true;
    const started = Date.now();
    const statuses = (await central.api('/instances/status')).data;
    assert.ok(Date.now() - started < 5000, `Status took ${Date.now() - started}ms`);
    assert.deepEqual(statuses.find(status => status.id === relayed.data.id), { id: relayed.data.id, online: false, remote: true });
    assert.equal(statuses.find(status => status.id === 'default').online, true);
    silent = false;
    assert.equal((await central.api('/instances/' + relayed.data.id, { method: 'DELETE' })).status, 200);

    // Reads and writes reach the remote's Caddy, not the central one.
    const file = (await remote.api('/caddyfile')).data;
    const proxied = await central.api('/caddyfile', { instanceId: id });
    assert.equal(proxied.status, 200);
    assert.equal(proxied.data, file);
    const changed = file.replace('test instance: alpha', 'test instance: federated');
    const saved = await central.api('/caddyfile?fmt=false&sort=false', { method: 'PUT', body: changed, plain: true, instanceId: id });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    assert.match(await (await fetch(remoteCaddy.httpUrl)).text(), /federated/);
    assert.doesNotMatch(await (await fetch(centralCaddy.httpUrl)).text(), /federated/);
    assert.equal((await remote.api('/caddyfile')).data, changed);
    const history = (await remote.api('/caddyfile/history')).data;
    assert.ok(JSON.stringify(history).includes(remote.credentials.username), 'The remote attributes the save to the administrator who approved it');

    // Labels for every instance are this backend's, even while a remote instance is selected.
    assert.equal((await central.api('/server-names/srv0', { method: 'PUT', body: { name: 'Central edge' } })).status, 200);
    assert.deepEqual((await central.api('/server-names/all', { instanceId: id })).data, { default: { srv0: 'Central edge' } });

    for (const path of ['/status', '/routes', '/tls', '/health', '/logs', '/metrics', '/metrics/raw']) {
        const response = await central.api(path, { instanceId: id });
        assert.equal(response.status, 200, path);
        // Some reads report a failure inside a 200
        assert.equal(response.data?.code, undefined, `${path}: ${JSON.stringify(response.data).slice(0, 300)}`);
    }
    assert.equal((await central.api('/status', { instanceId: id })).data.online, true);
    assert.match((await central.api('/metrics/raw', { instanceId: id })).data, /^caddy_/m);
    for (const path of ['/metrics', '/metrics/raw']) {
        assert.equal((await fetch(`${central.url}/api${path}`, { headers: { 'X-Instance-Id': 'default' } })).status, 200, `public ${path}`);
        const remoteRead = await fetch(`${central.url}/api${path}`, { headers: { 'X-Instance-Id': id } });
        assert.equal(remoteRead.status, 401, `public ${path} for the remote`);
        assert.equal((await remoteRead.json()).code, 'UNAUTHORIZED');
    }

    // Another browser session signs in for itself. It opens the live log by URL,
    // and the stream outlasts the transport's request timeout.
    const browser = await browserSession(central);
    assert.equal((await browser.request('/caddyfile', { instanceId: id })).data.code, 'REMOTE_SIGN_IN_REQUIRED');
    assert.deepEqual((await signInToRemote(central, remote, id, browser.request)).data, { instanceId: id });
    const stream = await fetch(`${central.url}/api/logs/stream?instance=${encodeURIComponent(id)}`, { headers: { Cookie: browser.cookie } });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get('content-type'), /text\/event-stream/);
    const late = (async () => {
        await delay(FEDERATION_TIMEOUT_MS + 2000);
        await fetch(remoteCaddy.httpUrl + '/error?case=federated-stream');
    })();
    await streamUntil(stream, /federated-stream/, FEDERATION_TIMEOUT_MS + 10000);
    await late;

    // Background work leaves the remote to its own backend: it never treats that
    // backend as a Caddy admin API or reads the remote's paths on this host.
    // Covers an upstream round and a drift round.
    await delay(Math.max(UPSTREAM_CHECK_INTERVAL_MS, DRIFT_CHECK_INTERVAL_MS) + 5000);
    const problems = (await central.api('/logs/app')).data.entries
        .filter(entry => ['warn', 'error'].includes(entry.level) && (entry.instanceId === id || entry.instance === 'Remote'
            || /\/config\/|Caddy API error/.test(entry.message + entry.path)));
    assert.deepEqual(problems, []);

    // Signing out here ends this browser's remote session; the other keeps its own.
    assert.equal((await browser.request('/auth/sessions/current', { method: 'DELETE' })).status, 200);
    assert.equal((await central.api('/caddyfile', { instanceId: id })).status, 200);

    // A credential change on the remote ends every session it issued.
    const renamed = await remote.api('/auth/credentials', { method: 'PATCH', body: { currentPassword: remote.credentials.password, username: remote.credentials.username } });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.data));
    const ended = await central.api('/caddyfile', { instanceId: id });
    assert.equal(ended.status, 403);
    assert.equal(ended.data.code, 'REMOTE_SIGN_IN_REQUIRED');
    assert.deepEqual((await central.api('/instances/status')).data.find(status => status.id === id), { id, online: false, remote: true, signInRequired: true });

    assert.equal((await central.api('/instances/' + id, { method: 'DELETE' })).status, 200);
});
