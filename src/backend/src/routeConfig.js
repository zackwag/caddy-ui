// Reads Caddy's HTTP config: `servers` is /config/apps/http/servers.

// Every route, with the server it belongs to.
export function listServerRoutes(servers) {
    return Object.entries(servers || {}).flatMap(([serverName, server]) =>
        (server.routes || []).map(route => ({ serverName, server, route })));
}

// Server IDs from Caddy's /config/apps/http/servers response, which is null
// when no http app is configured.
export function serverIdsFromConfig(servers) {
    if (!servers || typeof servers !== 'object' || Array.isArray(servers)) {
        return [];
    }
    return Object.keys(servers).sort();
}

// The hosts a route matches: its first host matcher's, or none.
export function getHosts(route) {
    return route.match?.find(m => m.host)?.host || [];
}

export function getHost(route) {
    return getHosts(route)[0] || null;
}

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
