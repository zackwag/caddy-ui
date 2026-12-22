import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { createServer as createHttpServer, request } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { checkDocker, Harness, IMAGE, isolatedBackendEnvironment, until } from '../dev-caddy/harness.mjs';
import { FixtureScope } from './lifecycle.mjs';

const root = resolve(import.meta.dirname, '../..');
const VERSION = 'dev-caddy-integration';
const exec = promisify(execFile);

// Chromium sees interface changes in its own network namespace. With remote
// Docker/Docker Desktop/DoOD the owned peer may not be visible here at all.
export function containerNetworkProbe(container, { platform = process.platform, read = readFile, list = readdir,
    peer = async signal => Number((await exec('docker', ['exec', container, 'cat', '/sys/class/net/eth0/iflink'], { signal, timeout: 2000 })).stdout.trim()) } = {}) {
    let index;
    return async signal => {
        signal?.throwIfAborted();
        if (platform !== 'linux') {
            return { status: 'not-applicable', reason: 'Browser is outside the Linux Docker host' };
        }
        index ??= await peer(signal);
        if (!Number.isInteger(index) || index < 1) {
            throw new Error('Owned container reported an invalid interface index');
        }
        let name;
        for (const candidate of await list('/sys/class/net')) {
            if (!candidate.startsWith('veth')) {
                continue;
            }
            try {
                if (Number(await read(`/sys/class/net/${candidate}/ifindex`, 'utf8')) === index) {
                    name = candidate;
                }
            } catch (error) {
                // Another container may disappear between listing and reading.
                if (error.code !== 'ENOENT') {
                    throw error;
                }
            }
        }
        if (!name) {
            return { status: 'not-applicable', reason: 'Owned Docker interface is outside the browser network namespace' };
        }
        const result = { interface: { index, name } };
        const setting = key => read(`/proc/sys/net/ipv6/conf/${name}/${key}`, 'utf8');
        if ((await setting('disable_ipv6')).trim() === '1') {
            return { ...result, status: 'ready', reason: 'IPv6 disabled on owned interface' };
        }
        if ((await setting('addr_gen_mode')).trim() === '1') {
            return { ...result, status: 'ready', reason: 'Link-local address generation disabled' };
        }
        const addresses = await read('/proc/net/if_inet6', 'utf8');
        for (const line of addresses.trim().split('\n')) {
            const [address, ifindex, , scope, flags, device] = line.trim().split(/\s+/);
            if (Number.parseInt(ifindex, 16) !== index || device !== name || scope !== '20') {
                continue;
            }
            if (!/^[a-f\d]{32}$/i.test(address) || !/^[a-f\d]+$/i.test(flags)) {
                throw new Error('Invalid IPv6 interface state');
            }
            const state = Number.parseInt(flags, 16);
            if (state & 0x08) {
                throw new Error(`IPv6 duplicate-address detection failed on ${name}`);
            }
            if (!(state & 0x40)) {
                return { ...result, status: 'ready', reason: 'Owned IPv6 link-local address is ready' };
            }
        }
        return { ...result, status: 'pending' };
    };
}

export async function waitForContainerNetwork(container, { signal, timeoutMs = 5000, probe = containerNetworkProbe(container) } = {}) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const bounded = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
        while (true) {
            bounded.throwIfAborted();
            const result = await probe(bounded);
            bounded.throwIfAborted();
            if (result.status !== 'pending') {
                return result;
            }
            await delay(50, undefined, { signal: bounded });
        }
    } catch (cause) {
        signal?.throwIfAborted();
        throw new Error(`Owned Caddy network was not ready before Chromium startup: ${cause.message}`, { cause });
    }
}

async function claimNamespace(harness) {
    try {
        return await harness.run(['create', '--name', `caddy-ui-test-${harness.project}-lease`,
            '--label', 'io.caddy-ui.test-fixture=true', '--label', `io.caddy-ui.test-project=${harness.project}`,
            '--network', 'none', '--entrypoint', 'sh', IMAGE, '-c', 'true']);
    } catch (cause) {
        if (/already in use/.test(cause.stderr || cause.message)) {
            throw new Error('Integration tests require a fresh, empty Docker namespace; another fixture already holds its lease', { cause });
        }
        throw cause;
    }
}

export function waitForHttp(url, { accept = response => response.ok, timeoutMs = 15000, signal } = {}) {
    return until(remaining => {
        const timeout = AbortSignal.timeout(Math.min(1000, remaining));
        return fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    }, accept, { signal, timeoutMs, retry: () => true, message: `Readiness timeout at ${url}` });
}

// Forwards one request to `base` as a reverse proxy would, replacing `headers`.
export function forward(req, res, base, headers = {}) {
    const remote = request(base + req.url, { method: req.method, headers: { ...req.headers, ...headers } }, response => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
    });
    remote.on('error', () => {
        if (!res.headersSent) {
            res.writeHead(502);
        }
        res.end();
    });
    res.on('close', () => remote.destroy());
    req.pipe(remote);
}

// Serves `handler` on a loopback port, over HTTPS when given `tls`, until `scope` closes.
export function serveLoopback(scope, handler, tls) {
    return scope.acquire(async () => {
        const server = tls ? createHttpsServer(tls, handler) : createHttpServer(handler);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        return server;
    }, async server => {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    });
}

export function waitForBackendPort(backend, { signal, timeoutMs = 15000 } = {}) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(reject, new Error('Backend did not report its listening port before readiness')), timeoutMs);
        const onAbort = () => finish(reject, signal.reason);
        const onClose = (code, signal) => finish(reject, new Error(`Backend exited (${code ?? signal}) before readiness`));
        const onError = error => finish(reject, error);
        const onMessage = message => {
            if (message?.type !== 'caddy-ui:listening') {
                return;
            }
            if (!Number.isInteger(message.port) || message.port < 1 || message.port > 65535) {
                finish(reject, new Error('Backend reported an invalid listening port'));
                return;
            }
            finish(resolve, message.port);
        };
        function finish(settle, value) {
            clearTimeout(timer);
            backend.removeListener('message', onMessage);
            backend.removeListener('close', onClose);
            backend.removeListener('error', onError);
            signal?.removeEventListener('abort', onAbort);
            settle(value);
        }
        backend.on('message', onMessage);
        backend.once('close', onClose);
        backend.once('error', onError);
        signal?.addEventListener('abort', onAbort, { once: true });
        if (signal?.aborted) {
            onAbort();
        }
    });
}

// A backend process whose port is reported over IPC, and its recent output.
export function spawnBackend({ env, backendEntry = 'src/backend/src/index.js' }) {
    let output = '';
    const backend = spawn(process.execPath, [resolve(root, backendEntry)], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    for (const stream of [backend.stdout, backend.stderr]) {
        stream.on('data', chunk => { output = (output + chunk).slice(-64000); });
    }
    return { backend, output: () => output };
}

export async function startBackend(scope, options) {
    const { backend, output } = await scope.acquire(() => spawnBackend(options), ({ backend }) => stopProcess(backend));
    try {
        const port = await waitForBackendPort(backend, { signal: scope.signal });
        return { backend, url: `http://127.0.0.1:${port}`, output };
    } catch (cause) {
        scope.signal.throwIfAborted();
        throw new Error(`${cause?.message ?? String(cause)}\n${output()}`, { cause });
    }
}

// The entry of a backend that runs a drift check when its test asks over IPC
// (`checkDrift`), so scenarios exercise the real monitor without a test
// endpoint or a minute-long wait for each poll.
export async function driftCheckingBackend(t) {
    const directory = await mkdtemp(join(tmpdir(), 'caddy-ui-drift-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const module = file => JSON.stringify(pathToFileURL(join(root, 'src/backend/src', file)).href);
    const entry = join(directory, 'backend.mjs');
    await writeFile(entry, `
        await import(${module('index.js')});
        const drift = await import(${module('configDrift.js')});
        const { hasUnsettledWrites } = await import(${module('caddy.js')});
        const { getInstances } = await import(${module('instances.js')});
        const { getRecentLogEntries } = await import(${module('logger.js')});
        const nativeFetch = globalThis.fetch;
        let failNextConfigRead = false;
        let changes = [];
        globalThis.fetch = (url, options) => {
            if (failNextConfigRead && String(url).endsWith('/config/')) {
                failNextConfigRead = false;
                return Promise.reject(new TypeError('Injected unavailable config read'));
            }
            return nativeFetch(url, options);
        };
        process.on('message', async ({ type, id, reset, failRead, liveJson } = {}) => {
            if (type !== 'test:drift') return;
            try {
                if (reset) {
                    drift.resetConfigDrift();
                    changes = [];
                    drift.onExternalConfigurationChange(change => { changes.push(change); });
                }
                if (failRead) failNextConfigRead = true;
                if (liveJson !== undefined) process.env.CADDY_UI_HISTORY_LIVE_JSON = String(liveJson);
                const deferred = getInstances().some(instance => hasUnsettledWrites(instance.adminUrl));
                await drift.checkAllInstances();
                process.send({ type: 'test:drift-result', id, state: drift.getConfigDriftState('default'), changes, deferred,
                    diagnostics: getRecentLogEntries().filter(entry => entry.message.startsWith('Configuration drift')).slice(-5) });
            } catch (error) {
                process.send({ type: 'test:drift-result', id, error: error.name });
            }
        });
    `);
    return entry;
}

let nextDriftCheck = 0;

// One drift check by a `driftCheckingBackend`: `reset` starts from a new
// baseline, `failRead` fails its next config read, and `liveJson` sets whether
// history keeps the full live config.
export function checkDrift(backend, { reset, failRead, liveJson } = {}, timeoutMs = 15000) {
    const id = ++nextDriftCheck;
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => finish(new Error('Drift IPC check timed out')), timeoutMs);
        const onMessage = message => {
            if (message?.type === 'test:drift-result' && message.id === id) {
                finish(message.error && new Error(message.error), message);
            }
        };
        function finish(error, result) {
            clearTimeout(timeout);
            backend.removeListener('message', onMessage);
            if (error) {
                reject(error);
            } else {
                resolve(result);
            }
        }
        backend.on('message', onMessage);
        backend.send({ type: 'test:drift', id, reset, failRead, liveJson }, error => { if (error) { finish(error); } });
    });
}

export async function stopProcess(child) {
    if (!child || child.exitCode !== null || child.signalCode !== null) {
        return;
    }
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), 3000);
    try { await exited; } finally { clearTimeout(force); }
}

// A Docker namespace nothing else uses, emptied when the scope closes.
export async function acquireHarness(scope, project = randomBytes(8).toString('hex')) {
    const harness = new Harness(project);
    await scope.run(() => checkDocker());
    // Docker's container-name claim is atomic across processes and clients.
    // Retain this stopped, unmounted container until every cleanup completes.
    await scope.acquire(() => claimNamespace(harness), id => harness.run(['rm', id]));
    const [containers, volumes] = await scope.run(() => Promise.all([harness.names(), harness.names('volume')]));
    if (containers.length || volumes.length) {
        throw new Error('Integration tests require a fresh, empty Docker namespace');
    }
    scope.defer(() => harness.removeAll({ confirmed: true, purge: true }));
    return harness;
}

// Each suite owns fresh resources and a temporary registry. It never uses .dev-caddy.
export function useTestStack(t, options = {}) {
    const signal = options.signal ? AbortSignal.any([t.signal, options.signal]) : t.signal;
    const scope = new FixtureScope(signal);
    t.after(() => scope.close());
    return createTestStack(scope, options);
}

// Browser fixtures pass their owner here so all services share one cleanup order.
export async function createTestStack(scope, { project, backendEntry, additionalLanguages = 'de', environment = {} } = {}) {
    const instances = new Map();
    let output = () => '';
    const close = () => scope.close();

    try {
        const harness = await acquireHarness(scope, project);
        const directory = await scope.acquire(() => mkdtemp(join(tmpdir(), 'caddy-ui-integration-')),
            directory => rm(directory, { recursive: true, force: true }));
        const first = await scope.run(() => harness.create('alpha'));
        instances.set('alpha', first);
        await waitForHttp(first.httpUrl + '/health', { signal: scope.signal });
        await waitForHttp(first.instance.adminUrl + '/config/', { signal: scope.signal });
        const env = isolatedBackendEnvironment(directory, first.instance, {
            APP_VERSION: VERSION + '-' + harness.project, LOG_LEVEL: 'info', CADDY_UI_ADDITIONAL_LANGUAGES: additionalLanguages, ...environment,
        });
        await scope.run(async () => {
            await mkdir(join(directory, 'backend'), { recursive: true });
            await writeFile(env.INSTANCES_PATH, JSON.stringify([{ id: 'default', ...first.instance }]));
            await writeFile(env.SETTINGS_PATH, JSON.stringify({ firstTimeRun: false, theme: 'dark', language: 'en', routeChecks: false }));
        });
        const { backend, url, output: log } = await startBackend(scope, { env, ...(backendEntry ? { backendEntry } : {}) });
        output = log;
        let requestContext;
        let cookie = '';
        async function csrfContext() {
            if (!requestContext) {
                requestContext = fetch(url + '/api/auth/csrf', { headers: { Cookie: cookie }, signal: scope.signal }).then(async response => {
                    const replacement = response.headers.getSetCookie().at(-1);
                    if (replacement) {
                        cookie = replacement.split(';')[0];
                    }
                    return { Cookie: cookie, 'X-CSRF-Token': (await response.json()).csrfToken };
                });
            }
            return requestContext;
        }
        async function api(path, { method = 'GET', body, instanceId = 'default', plain = false, headers = {} } = {}) {
            const response = await fetch(url + '/api' + path, {
                method,
                headers: { ...await csrfContext(), 'X-Instance-Id': instanceId, ...(body === undefined ? {} : { 'Content-Type': plain ? 'text/plain' : 'application/json' }), ...headers },
                ...(body === undefined ? {} : { body: plain ? body : JSON.stringify(body) }),
                signal: AbortSignal.any([scope.signal, AbortSignal.timeout(15000)]),
            });
            const replacement = response.headers.getSetCookie().at(-1);
            if (replacement) {
                cookie = replacement.split(';')[0];
                requestContext = undefined;
            }
            const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text();
            return { status: response.status, requestId: response.headers.get('X-Request-ID'), headers: response.headers, data };
        }
        const credentials = { username: 'integration-administrator', password: randomBytes(24).toString('base64url') };
        const enrollment = await api('/auth/setup', { method: 'POST', body: credentials });
        if (enrollment.status !== 200) {
            throw new Error('Integration administrator setup failed');
        }
        return {
            harness, directory, url, instances, close, api, credentials, backend,
            async create(name) {
                const info = await scope.run(() => harness.create(name));
                await waitForHttp(info.httpUrl + '/health', { signal: scope.signal });
                instances.set(name, info);
                return info;
            },
        };
    } catch (error) {
        try { await close(); } catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Integration startup and cleanup failed', { cause: cleanupError }); }
        throw new Error(`Integration startup failed: ${error?.message ?? String(error)}\n${output()}`, { cause: error });
    }
}
