// The User-Agents caddy/ui sends to Caddy, so the Logs view can tell its own
// requests from everyone else's.
export const ADMIN_USER_AGENT = 'caddy-ui';
export const ROUTE_CHECK_USER_AGENT = 'caddy-ui-route-check';

// Caddy logs request headers as JSON in both its json and console formats.
const OWN_REQUEST = new RegExp(`"User-Agent":\\["(?:${ADMIN_USER_AGENT}|${ROUTE_CHECK_USER_AGENT})"\\]`);

// Whether a Caddy log line records a request caddy/ui made: admin API polling
// or a route check.
export function isOwnRequest(line) {
    return OWN_REQUEST.test(line);
}
