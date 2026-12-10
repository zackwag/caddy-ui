import { createConnection } from 'net';
import { caddyUpstreamPool } from './caddy.js';
import logger from './logger.js';
import { readCaddyMetrics } from './caddyMetrics.js';

const TCP_TIMEOUT_MS = 3000;
const GAUGE_GAP_MS = 15_000;
// Keep the 30s term in sync with PROBES.upstream.intervalMs in monitoring.js.
// This lets a sample from the previous monitor round bridge one reload.
const MAX_SAMPLE_AGE_MS = 30_000 + GAUGE_GAP_MS;
const lastActiveSamples = new Map();

// Admin APIs whose upstream pool couldn't be read on the last check, so the
// failure is logged once per outage rather than on every check.
const poolReadFailures = new Set();

// Upstreams whose last dial failed, as `${adminUrl} ${dial}`, so a failure
// and its recovery are each logged once.
const dialFailures = new Set();

// Caddy only counts failures (`fails` in /reverse_proxy/upstreams) when the
// handler has passive health checks with a non-zero fail_duration. Without
// that the count stays 0 forever, so the pool can't vouch for an upstream.
function passivePolicy(handler) {
    const passive = handler.health_checks?.passive;
    if (!passive?.fail_duration || /^0[a-zµ]*$/i.test(String(passive.fail_duration))) {
        return null;
    }
    return { maxFails: passive.max_fails || 1 };
}

export function extractUpstreamTargets(route) {
    const results = [];
    function walk(handles) {
        for (const h of handles || []) {
            if (h.handler === 'reverse_proxy' && h.upstreams) {
                const passive = passivePolicy(h);
                for (const u of h.upstreams) {
                    if (u.dial) {
                        results.push({ dial: u.dial, passive });
                    }
                }
            }
            if (h.routes) {
                for (const r of h.routes) {
                    walk(r.handle);
                }
            }
        }
    }
    walk(route.handle);
    return results;
}

// The gauge is keyed by dial address only. A second handler can publish a
// different value for that address, even if it lives in an error route that
// isn't listed on the dashboard. Only use a gauge attributable to one handler
// with an enabled active check. Without active checks a dead upstream can be 1.
function activeGaugeTargets(servers) {
    const seen = new Set();
    const eligible = new Set();
    function visit(node) {
        if (!node || typeof node !== 'object') {
            return;
        }
        if (node.handler === 'reverse_proxy') {
            const active = node.health_checks?.active;
            for (const { dial } of node.upstreams || []) {
                if (seen.has(dial)) {
                    eligible.delete(dial);
                } else if (active?.uri || active?.path || active?.port) {
                    eligible.add(dial);
                }
                seen.add(dial);
            }
        }
        Object.values(node).forEach(visit);
    }
    visit(servers);
    return eligible;
}

async function readActiveHealth(adminUrl, servers) {
    const eligible = activeGaugeTargets(servers);
    const health = new Map();
    const now = Date.now();
    for (const [url, entry] of lastActiveSamples) {
        if (now - entry.checkedAt > MAX_SAMPLE_AGE_MS) {
            lastActiveSamples.delete(url);
        }
    }
    if (!eligible.size) {
        lastActiveSamples.delete(adminUrl);
        return health;
    }

    // Give each read its own map so an older scrape finishing after a config
    // change cannot overwrite a newer observation.
    const previous = lastActiveSamples.get(adminUrl)?.samples;
    const current = new Map();
    const entry = { checkedAt: now, samples: previous };
    lastActiveSamples.set(adminUrl, entry);
    let samples;
    try {
        samples = await readCaddyMetrics(adminUrl);
    } catch (err) {
        entry.samples = current;
        logger.debug('Caddy upstream metrics unavailable', { adminUrl, error: err.message });
        return health;
    }
    for (const { name, labels, value } of samples) {
        if (name === 'caddy_reverse_proxy_upstreams_healthy' && eligible.has(labels.upstream) && (value === 0 || value === 1)) {
            health.set(labels.upstream, value === 1);
            current.set(labels.upstream, { healthy: value === 1, seenAt: now });
        }
    }
    // Provisioning another reverse_proxy handler clears the gauge until Caddy's next 10s tick.
    for (const dial of eligible) {
        const sample = previous?.get(dial);
        if (sample && !health.has(dial) && now - sample.seenAt <= MAX_SAMPLE_AGE_MS) {
            const missingSince = sample.missingSince ?? now;
            if (now - missingSince < GAUGE_GAP_MS) {
                current.set(dial, { ...sample, missingSince });
                health.set(dial, sample.healthy);
            }
        }
    }
    entry.samples = current;
    return health;
}

// Apply the handler's passive failure threshold to the active or TCP observation.
export function isUpstreamOnline(healthy, passive, poolEntry) {
    if (!healthy) {
        return false;
    }
    return !(passive && poolEntry && poolEntry.fails >= passive.maxFails);
}

// The hosts a route matches: its first host matcher's, or none.
export function getHosts(route) {
    return route.match?.find(m => m.host)?.host || [];
}

export function getHost(route) {
    return getHosts(route)[0] || null;
}

// checkInstanceUpstreams returns one result per route, so an upstream shared
// by several routes shows up more than once. Collapses them to one result per
// upstream, online only if every route's check agreed, labeled with the
// domains that use it.
export function resultsByUpstream(checks) {
    const results = new Map();
    for (const { upstream, online, domain, failure } of checks) {
        const result = results.get(upstream) || { target: upstream, online: true, domains: new Set() };
        result.online &&= online;
        if (!online && failure) {
            result.failure ??= failure;
        }
        if (domain) {
            result.domains.add(domain);
        }
        results.set(upstream, result);
    }
    return [...results.values()].map(({ target, online, domains, failure }) => ({
        ...(failure && { failure }),
        target, online, label: domains.size ? `${[...domains].join(', ')} (${target})` : target,
    }));
}

// Resolves null when the upstream accepts a connection, otherwise why it
// didn't: the socket error code (ECONNREFUSED, EHOSTUNREACH, ...) or TIMEOUT,
// and how long the attempt took.
function checkTCP(host, port) {
    const started = Date.now();
    return new Promise((resolve) => {
        const socket = createConnection({ host, port: parseInt(port), timeout: TCP_TIMEOUT_MS });
        const fail = error => {
            clearTimeout(timer);
            socket.destroy();
            resolve({ error, elapsedMs: Date.now() - started });
        };
        const timer = setTimeout(() => fail('TIMEOUT'), TCP_TIMEOUT_MS);
        socket.on('connect', () => { clearTimeout(timer); socket.destroy(); resolve(null); });
        socket.on('error', err => fail(err.code || err.message));
        socket.on('timeout', () => fail('TIMEOUT'));
    });
}

// Logs when an upstream stops accepting connections, with the reason, and
// when it accepts them again, so an offline notification can be traced to
// a refused connection, a timeout or a routing failure (#554).
function logDialTransition(adminUrl, upstream, failure) {
    const key = `${adminUrl} ${upstream}`;
    if (failure && !dialFailures.has(key)) {
        dialFailures.add(key);
        logger.warn('Upstream unreachable', { adminUrl, upstream, error: failure.error, elapsedMs: failure.elapsedMs });
    } else if (!failure && dialFailures.delete(key)) {
        logger.info('Upstream reachable again', { adminUrl, upstream });
    }
}

// Determines online/offline for every reverse_proxy upstream in `servers`, an
// instance's /config/apps/http/servers. Prefer its active health observation
// when available, otherwise dial from the backend. observations.js shares the
// result across callers.
export async function checkInstanceUpstreams(adminUrl, servers) {
    const checks = [];
    for (const [serverName, server] of Object.entries(servers || {})) {
        for (const route of server.routes || []) {
            const domain = getHost(route);
            for (const { dial: upstream, passive } of extractUpstreamTargets(route)) {
                const [host, port] = upstream.split(':');
                if (host && port) {
                    checks.push({ domain, upstream, host, port, server: serverName, passive });
                }
            }
        }
    }

    const activeHealthRead = readActiveHealth(adminUrl, servers);
    const caddyPool = {};
    if (checks.some(c => c.passive)) {
        // Without the pool, upstreams are judged by the dial alone
        try {
            for (const entry of await caddyUpstreamPool(adminUrl)) {
                if (entry.address) {
                    caddyPool[entry.address] = entry;
                }
            }
            if (poolReadFailures.delete(adminUrl)) {
                logger.info('Caddy upstream pool readable again', { adminUrl });
            }
        } catch (err) {
            if (!poolReadFailures.has(adminUrl)) {
                poolReadFailures.add(adminUrl);
                logger.warn('Caddy upstream pool unavailable; passive health check failures are not counted', { adminUrl, error: err.message });
            }
        }
    }

    const activeHealth = await activeHealthRead;

    // Upstreams shared by several routes are dialed once per call
    const dials = new Map();
    const dialError = (upstream, host, port) => {
        if (!dials.has(upstream)) {
            dials.set(upstream, checkTCP(host, port).then(failure => {
                logDialTransition(adminUrl, upstream, failure);
                return failure;
            }));
        }
        return dials.get(upstream);
    };

    return Promise.all(checks.map(async ({ passive, ...check }) => {
        const active = activeHealth.get(check.upstream);
        const error = active === undefined ? (await dialError(check.upstream, check.host, check.port))?.error : null;
        const source = active === undefined ? 'backend-tcp' : 'caddy-active';
        const online = isUpstreamOnline(active ?? !error, passive, caddyPool[check.upstream]);
        let failure;
        if (error) {
            failure = `TCP from caddy-ui: ${error}`;
        } else if (active === false) {
            failure = 'Caddy marked the upstream unhealthy';
        } else if (!online) {
            failure = 'Caddy passive failure threshold reached';
        }
        return { ...check, online, source, failure };
    }));
}
