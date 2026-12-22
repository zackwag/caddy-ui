// Helpers for the routes GET /api/routes lists (backend routeSummaries.js),
// shared by the Routes and Metrics views.

// What a route's notes and maintenance are stored under: its hosts, or '' when
// it has none.
export function getRouteHost(route) {
    return route.hosts.join(", ");
}

// Display only: never feed this fallback into the saved title or Caddyfile.
export function getRouteTitle(route, title) {
    if (title) {
        return title;
    }
    const [host] = route.hosts;
    if (!host) {
        return '';
    }
    const hostname = host.replace(/\.$/, '');
    const labels = hostname.split('.');
    if (hostname.length > 253 || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)
        || !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
        return '';
    }
    return labels[0];
}

// What each route status is called, wherever it's shown. A route in maintenance
// isn't checked.
export const STATUS_LABEL_KEYS = {
    online: 'routes.online',
    partial: 'routes.partial',
    offline: 'routes.offline',
    maintenance: 'routes.maintenance',
    unknown: 'uptime.noData',
    none: 'uptime.noData',
};

// none: nothing to check; unknown: not checked yet. Each upstream's state is
// the monitor's latest record of it.
function upstreamsStatus(upstreams, uptime) {
    if (!upstreams.length) {
        return 'none';
    }
    const known = upstreams.map(upstream => uptime[upstream]?.currentlyOnline).filter(online => online !== undefined);
    if (!known.length) {
        return 'unknown';
    }
    const online = known.filter(Boolean).length;
    return online === upstreams.length ? 'online' : online > 0 ? 'partial' : 'offline';
}

// A route's status, the same wherever it's shown. With route checks on, a route
// that can be requested by name uses its own check, including one with no
// upstream; the rest (wildcards, catch-alls) and excluded routes follow their
// upstreams. Uptime and history follow a route's first upstream, while status
// considers all of them.
export function getRouteStatus(route, { uptime, routeUptime, routeChecks, excludes }) {
    const { upstreams } = route;
    const probeHost = routeChecks ? route.check?.host ?? null : null;
    const excluded = !!probeHost && excludes.has(probeHost.toLowerCase());
    const checkHost = excluded ? null : probeHost;
    const stats = (checkHost ? routeUptime[checkHost] : uptime[upstreams[0]]) || null;
    const upstreamState = upstreamsStatus(upstreams, uptime);
    const status = !checkHost ? upstreamState : !stats ? 'unknown' : stats.currentlyOnline ? 'online' : 'offline';
    const failedUpstream = upstreams.find(dial => uptime[dial]?.currentlyOnline === false && uptime[dial].lastFailure);
    const failure = checkHost ? stats?.lastFailure : failedUpstream && `${failedUpstream} — ${uptime[failedUpstream].lastFailure}`;
    return {
        upstreams, probeHost, excluded, checkHost, stats, upstreamState, status,
        // Route checks run every 5 minutes, so don't wait for a second one
        pct: stats && stats.total > (checkHost ? 0 : 1) ? stats.pct : null,
        failure: status === 'offline' || status === 'partial' ? failure || null : null,
        history: checkHost ? { route: checkHost } : upstreams.length ? { upstream: upstreams[0] } : null,
    };
}

// Whether a status says anything about the route yet.
export const isTracked = status => status !== 'unknown' && status !== 'none';

// Worst uptime first, for getRouteStatus results; one with no uptime yet sorts last.
export const compareUptime = (a, b) => (a.pct ?? 101) - (b.pct ?? 101);
