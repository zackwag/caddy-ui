import { createConnection } from 'net';
import { caddyUpstreamPool } from './caddy.js';
import logger from './logger.js';

const TCP_TIMEOUT_MS = 3000;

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

// An upstream is online when caddy-ui can dial it and, if passive health
// checks are on, Caddy hasn't marked it down after failed requests.
export function isUpstreamOnline(dialed, passive, poolEntry) {
    if (!dialed) {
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
    for (const { upstream, online, domain } of checks) {
        const result = results.get(upstream) || { target: upstream, online: true, domains: new Set() };
        result.online &&= online;
        if (domain) {
            result.domains.add(domain);
        }
        results.set(upstream, result);
    }
    return [...results.values()].map(({ target, online, domains }) => ({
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
// instance's /config/apps/http/servers, with a TCP dial, also consulting
// Caddy's upstream pool for handlers with passive health checks (see
// isUpstreamOnline). Callers go through observations.js, which reads the
// config once and shares the results.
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

    // Upstreams shared by several routes are dialed once per call
    const dials = new Map();
    const dial = (upstream, host, port) => {
        if (!dials.has(upstream)) {
            dials.set(upstream, checkTCP(host, port).then(failure => {
                logDialTransition(adminUrl, upstream, failure);
                return failure;
            }));
        }
        return dials.get(upstream);
    };

    return Promise.all(checks.map(async ({ passive, ...check }) => ({
        ...check,
        online: isUpstreamOnline(!await dial(check.upstream, check.host, check.port), passive, caddyPool[check.upstream]),
    })));
}
