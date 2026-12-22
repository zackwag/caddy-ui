import { describe, expect, it } from 'vitest';
import { collectRouteTargets, failureReason, isRouteUp } from '../src/routeChecks.js';
import { sanitizeHostList } from '../src/settings.js';

const route = (host, extra = {}) => ({ match: [{ host: [host] }], handle: [], ...extra });

describe('collectRouteTargets', () => {
    it('builds one target per host with the server port and scheme', () => {
        const servers = {
            srv0: { listen: [':443'], routes: [route('a.example.com'), route('b.internal')] },
            srv1: { listen: [':80'], routes: [route('plain.example.com')] },
        };
        expect(collectRouteTargets(servers)).toEqual([
            { host: 'a.example.com', scheme: 'https', port: 443, server: 'srv0' },
            { host: 'b.internal', scheme: 'https', port: 443, server: 'srv0' },
            { host: 'plain.example.com', scheme: 'http', port: 80, server: 'srv1' },
        ]);
    });

    it('skips routes without a concrete host', () => {
        const servers = {
            srv0: {
                listen: [':443'],
                routes: [
                    { handle: [] },
                    { match: [{ path: ['/api/*'] }], handle: [] },
                    route('*.example.com'),
                    route('{$SITE}'),
                ],
            },
        };
        expect(collectRouteTargets(servers)).toEqual([]);
    });

    it('dedupes hosts across routes and servers', () => {
        const servers = {
            srv0: { listen: [':443'], routes: [route('a.example.com'), route('a.example.com')] },
            srv1: { listen: [':8443'], routes: [route('a.example.com')] },
        };
        expect(collectRouteTargets(servers)).toHaveLength(1);
    });

    it('skips excluded hosts, ignoring case', () => {
        const servers = { srv0: { listen: [':443'], routes: [route('a.example.com'), route('Files.Example.com')] } };
        expect(collectRouteTargets(servers, ['files.example.com']).map(t => t.host)).toEqual(['a.example.com']);
    });

    it.each([
        ['an address and port', { listen: ['0.0.0.0:8443'] }, 'https', 8443],
        ['the HTTP port', { listen: ['tcp/:80'] }, 'http', 80],
        ['its first TCP listener, past HTTP/3', { listen: ['udp/:443', ':8443'] }, 'https', 8443],
        ['the first port of a range', { listen: [':8000-8010'] }, 'https', 8000],
        ['HTTP without automatic HTTPS', { listen: [':8080'], automatic_https: { disable: true } }, 'http', 8080],
        ['HTTPS with TLS policies of its own', { listen: [':8443'], automatic_https: { disable: true }, tls_connection_policies: [{}] }, 'https', 8443],
    ])('requests a server at %s', (_, server, scheme, port) => {
        expect(collectRouteTargets({ srv0: { ...server, routes: [route('a.example.com')] } })).toEqual([{ host: 'a.example.com', scheme, port, server: 'srv0' }]);
    });

    it('skips servers without a TCP listener', () => {
        expect(collectRouteTargets({ srv0: { routes: [route('a.example.com')] } })).toEqual([]);
    });
});

describe('isRouteUp', () => {
    it('treats success, redirects, and auth challenges as up', () => {
        for (const code of [200, 204, 301, 302, 308, 401, 403, 404]) {
            expect(isRouteUp(code)).toBe(true);
        }
    });

    it('treats server errors and no response as down', () => {
        for (const code of [500, 502, 503, 504, 0, null, undefined]) {
            expect(isRouteUp(code)).toBe(false);
        }
    });
});

describe('failureReason', () => {
    it('is null for an online route', () => {
        expect(failureReason({ online: true, statusCode: 200, error: null })).toBeNull();
    });

    it('reports the status code a route answered with', () => {
        expect(failureReason({ online: false, statusCode: 500, error: null })).toBe('HTTP 500');
    });

    it('reports the error when nothing answered', () => {
        expect(failureReason({ online: false, statusCode: null, error: 'certificate has expired' })).toBe('certificate has expired');
        expect(failureReason({ online: false, statusCode: null, error: null })).toBe('No response');
    });
});

describe('sanitizeHostList', () => {
    it('trims, lowercases, and dedupes hosts', () => {
        expect(sanitizeHostList([' Files.Example.com ', 'files.example.com', 'b.internal'])).toEqual(['files.example.com', 'b.internal']);
    });

    it('drops non-strings, empty, and overlong entries', () => {
        expect(sanitizeHostList(['ok.internal', '', '   ', 42, null, 'x'.repeat(254)])).toEqual(['ok.internal']);
    });

    it('returns an empty list for anything but an array', () => {
        expect(sanitizeHostList('files.example.com')).toEqual([]);
        expect(sanitizeHostList(undefined)).toEqual([]);
    });
});
