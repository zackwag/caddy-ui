import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { useTestStack } from './stack.mjs';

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

test('a central caddy/ui manages a remote instance with a management token', { timeout: 180000 }, async t => {
    const remote = await useTestStack(t);
    // Public metrics on the central must not extend to the remote it manages.
    const central = await useTestStack(t, { environment: { CADDY_UI_PUBLIC_METRICS: 'true' } });
    const remoteCaddy = remote.instances.get('alpha');
    const centralCaddy = central.instances.get('alpha');

    const issued = await remote.api('/auth/tokens', { method: 'POST', body: {
        name: 'Central', scopes: ['management'], instanceIds: ['default'], expiresInDays: 1,
    } });
    assert.equal(issued.status, 201);
    const { token } = issued.data;

    // The token reaches its instance's routes but none of the application-wide ones,
    // so it can't repoint its instance at another file or container.
    const bearer = (path, { method = 'GET', body } = {}) => fetch(remote.url + '/api' + path, { method,
        headers: { Authorization: 'Bearer ' + token, 'X-Instance-Id': 'default', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
    for (const [method, path, body] of [
        ['GET', '/instances'], ['PUT', '/instances/default', { configPath: '/etc/passwd' }], ['POST', '/instances', { name: 'Added' }],
        ['GET', '/settings'], ['GET', '/custom-themes'], ['GET', '/notifications/config'], ['GET', '/audit'], ['GET', '/logs/app'],
    ]) {
        const response = await bearer(path, { method, body });
        assert.equal(response.status, 403, `${method} ${path}`);
        assert.equal((await response.json()).code, 'FORBIDDEN', `${method} ${path}`);
    }
    assert.equal((await remote.api('/instances')).data[0].configPath, remoteCaddy.instance.configPath);
    assert.equal((await bearer('/caddyfile')).status, 200);
    assert.equal((await bearer('/auth/tokens')).status, 401);

    const backendUrl = remote.url.replace('127.0.0.1', privateAddress());
    const self = await central.api('/instances', { method: 'POST', body: {
        name: 'Itself', backendUrl: central.url.replace('127.0.0.1', privateAddress()), remoteInstanceId: 'default', federationToken: token,
    } });
    assert.equal(self.status, 508, 'A backend URL that leads back to this backend is refused');
    assert.equal(self.data.code, 'REMOTE_LOOP');
    const enrolled = await central.api('/instances', { method: 'POST', body: {
        name: 'Remote', backendUrl, remoteInstanceId: 'default', federationToken: token,
    } });
    assert.equal(enrolled.status, 201, JSON.stringify(enrolled.data));
    const id = enrolled.data.id;
    assert.ok(!JSON.stringify(enrolled.data).includes(token), 'Enrollment never returns the token');
    assert.ok(!JSON.stringify((await central.api('/instances')).data).includes(token), 'Listing never returns the token');
    const tokensPath = join(central.directory, 'backend', 'federation-tokens.json');
    assert.ok((await readFile(tokensPath, 'utf8')).includes(token), 'The central backend stores the token');
    assert.deepEqual((await central.api('/instances/status')).data.find(status => status.id === id), { id, online: true, remote: true });

    // A remote that accepts connections but never answers can't hold up everyone's status.
    const sockets = new Set();
    const silent = createServer(socket => sockets.add(socket));
    await new Promise(resolve => silent.listen(0, '0.0.0.0', resolve));
    t.after(() => new Promise(resolve => {
        silent.close(resolve);
        for (const socket of sockets) {
            socket.destroy();
        }
    }));
    const hung = await central.api('/instances', { method: 'POST', body: {
        name: 'Silent', backendUrl: `http://${privateAddress()}:${silent.address().port}`, federationToken: token,
    } });
    assert.equal(hung.status, 201, JSON.stringify(hung.data));
    const started = Date.now();
    const statuses = (await central.api('/instances/status')).data;
    assert.ok(Date.now() - started < 5000, `Status took ${Date.now() - started}ms`);
    assert.deepEqual(statuses.find(status => status.id === hung.data.id), { id: hung.data.id, online: false, remote: true });
    assert.equal(statuses.find(status => status.id === 'default').online, true);
    assert.equal((await central.api('/instances/' + hung.data.id, { method: 'DELETE' })).status, 200);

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
    assert.ok(JSON.stringify(history).includes('Central'), 'The remote attributes the save to the token');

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

    // A browser opens the live log by URL, and it outlasts the transport's request timeout.
    const cookie = await signIn(central);
    const stream = await fetch(`${central.url}/api/logs/stream?instance=${encodeURIComponent(id)}`, { headers: { Cookie: cookie } });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get('content-type'), /text\/event-stream/);
    const late = (async () => {
        await delay(12000);
        await fetch(remoteCaddy.httpUrl + '/error?case=federated-stream');
    })();
    await streamUntil(stream, /federated-stream/, 20000);
    await late;

    // Background work leaves the remote to its own backend: it never treats that
    // backend as a Caddy admin API or reads the remote's paths on this host.
    // Covers an upstream round and a drift round (every 30 and 60 seconds).
    await delay(65000);
    const problems = (await central.api('/logs/app')).data.entries
        .filter(entry => ['warn', 'error'].includes(entry.level) && (entry.instanceId === id || entry.instance === 'Remote'
            || /\/config\/|Caddy API error/.test(entry.message + entry.path)));
    assert.deepEqual(problems, []);

    // A revoked token is reported as an authentication failure.
    assert.equal((await remote.api('/auth/tokens/' + issued.data.id, { method: 'DELETE' })).status, 200);
    const revoked = await central.api('/caddyfile', { instanceId: id });
    assert.equal(revoked.status, 502);
    assert.equal(revoked.data.code, 'REMOTE_AUTH_FAILED');
    assert.deepEqual((await central.api('/instances/status')).data.find(status => status.id === id), { id, online: false, remote: true });

    assert.equal((await central.api('/instances/' + id, { method: 'DELETE' })).status, 200);
    assert.ok(!(await readFile(tokensPath, 'utf8')).includes(token), 'Removing the instance forgets its token');
});
