import { getSiteAddresses } from './observations.js';
import { stripPrefixOf } from './reverseProxyRoute.js';
import { routeCheckTarget } from './routeChecks.js';
import { extractUpstreamTargets, getHosts } from './upstreamChecks.js';

// What each route in an instance's live config is, worked out once here so the
// UI, route checks and edits agree: GET /api/routes returns these.
//
// `source` says where a route comes from, and `operations` which edits it
// supports there:
// - managed: added by caddy-ui (it has an `@id`); edited through its form
// - caddyfile: a site block in the Caddyfile serves exactly its hosts
// - config: no site block's address is exactly its hosts. It was loaded
//   through the admin API or a JSON config, its site address adds a port, or
//   it has no hosts (`:80`), so caddy-ui can't edit it
// - unknown: the Caddyfile couldn't be read, so nothing is offered
export const ROUTE_SOURCES = ['managed', 'caddyfile', 'config', 'unknown'];
const OPERATIONS = { managed: ['edit', 'delete'], caddyfile: ['edit', 'delete', 'maintenance'], config: [], unknown: [] };

// `sites` holds the site addresses the Caddyfile defines, or is null when it
// couldn't be read. A site's address is matched against the route's hosts
// joined by ", ", the key site-block edits and maintenance use.
export function summarizeRoute(serverName, server, route, sites) {
    const hosts = getHosts(route);
    const host = hosts.join(', ');
    const upstreams = extractUpstreamTargets(route).map(target => target.dial);
    const id = route['@id'] || null;
    const source = id ? 'managed' : !sites ? 'unknown' : host && sites.has(host) ? 'caddyfile' : 'config';
    return {
        server: serverName,
        hosts,
        upstreams,
        // Ignores the user's exclusions, which the UI applies from its settings
        check: routeCheckTarget(server, route),
        source,
        managed: id ? { id, domain: host, upstream: upstreams.join(', '), stripPrefix: stripPrefixOf(route) } : null,
        operations: OPERATIONS[source],
    };
}

// Every route of `servers`, the instance's getServers result.
export async function listRoutes(instance, servers) {
    const entries = Object.entries(servers).filter(([, server]) => server.routes?.length);
    const sites = entries.length ? await getSiteAddresses(instance, servers) : null;
    return entries.flatMap(([serverName, server]) => server.routes.map(route => summarizeRoute(serverName, server, route, sites)));
}
