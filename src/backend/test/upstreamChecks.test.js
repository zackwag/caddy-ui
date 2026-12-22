import { describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:net';
import { once } from 'node:events';
import logger from '../src/logger.js';
import { extractUpstreamTargets, getHost } from '../src/routeConfig.js';
import { checkInstanceUpstreams, resultsByUpstream } from '../src/upstreamChecks.js';

const { caddyMetrics, caddyUpstreamPool } = vi.hoisted(() => ({ caddyMetrics: vi.fn(), caddyUpstreamPool: vi.fn() }));
vi.mock('../src/caddy.js', async importOriginal => ({ ...await importOriginal(), caddyMetrics, caddyUpstreamPool }));

// The addresses a route proxies to
const dials = route => extractUpstreamTargets(route).map(target => target.dial);

describe('extractUpstreamTargets dials', () => {
    it('extracts dial addresses from reverse_proxy handlers', () => {
        const route = {
            handle: [{
                handler: 'reverse_proxy',
                upstreams: [{ dial: 'localhost:8080' }],
            }],
        };
        expect(dials(route)).toEqual(['localhost:8080']);
    });

    it('extracts from nested subroute handlers', () => {
        const route = {
            handle: [{
                handler: 'subroute',
                routes: [{
                    handle: [{
                        handler: 'reverse_proxy',
                        upstreams: [{ dial: 'app:3000' }],
                    }],
                }],
            }],
        };
        expect(dials(route)).toEqual(['app:3000']);
    });

    it('extracts multiple upstreams', () => {
        const route = {
            handle: [{
                handler: 'reverse_proxy',
                upstreams: [
                    { dial: 'app1:3000' },
                    { dial: 'app2:3001' },
                ],
            }],
        };
        expect(dials(route)).toEqual(['app1:3000', 'app2:3001']);
    });

    it('returns empty array for non-proxy handlers', () => {
        const route = {
            handle: [{ handler: 'file_server' }],
        };
        expect(dials(route)).toEqual([]);
    });

    it('returns empty array for missing handle', () => {
        expect(dials({})).toEqual([]);
    });

    it('skips upstreams without dial', () => {
        const route = {
            handle: [{
                handler: 'reverse_proxy',
                upstreams: [{ dial: 'app:3000' }, {}],
            }],
        };
        expect(dials(route)).toEqual(['app:3000']);
    });
});

describe('extractUpstreamTargets', () => {
    it('has no passive policy without health checks', () => {
        const route = { handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: 'app:3000' }] }] };
        expect(extractUpstreamTargets(route)).toEqual([{ dial: 'app:3000', passive: null }]);
    });

    it('has no passive policy with only active health checks', () => {
        const route = {
            handle: [{
                handler: 'reverse_proxy',
                health_checks: { active: { uri: '/health' } },
                upstreams: [{ dial: 'app:3000' }],
            }],
        };
        expect(extractUpstreamTargets(route)[0].passive).toBeNull();
    });

    it('has no passive policy when fail_duration is zero or missing', () => {
        for (const passive of [{ max_fails: 3 }, { fail_duration: 0 }, { fail_duration: '0s' }]) {
            const route = { handle: [{ handler: 'reverse_proxy', health_checks: { passive }, upstreams: [{ dial: 'app:3000' }] }] };
            expect(extractUpstreamTargets(route)[0].passive).toBeNull();
        }
    });

    it('reads max_fails from passive health checks, defaulting to 1', () => {
        const target = (passive) => extractUpstreamTargets({
            handle: [{ handler: 'reverse_proxy', health_checks: { passive }, upstreams: [{ dial: 'app:3000' }] }],
        })[0].passive;
        expect(target({ fail_duration: 30000000000 })).toEqual({ maxFails: 1 });
        expect(target({ fail_duration: '30s', max_fails: 3 })).toEqual({ maxFails: 3 });
    });

    it('takes the passive policy from the handler each upstream belongs to', () => {
        const route = {
            handle: [{
                handler: 'subroute',
                routes: [
                    { handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: 'a:1' }] }] },
                    { handle: [{ handler: 'reverse_proxy', health_checks: { passive: { fail_duration: '10s' } }, upstreams: [{ dial: 'b:2' }] }] },
                ],
            }],
        };
        expect(extractUpstreamTargets(route)).toEqual([
            { dial: 'a:1', passive: null },
            { dial: 'b:2', passive: { maxFails: 1 } },
        ]);
    });
});

describe('passive health checks', () => {
    it.each([
        ['is offline when the dial fails, whatever the pool says', { listening: false, maxFails: 1, fails: 0, online: false }],
        ['ignores pool fails without passive health checks', { fails: 5, online: true }],
        ['is offline once fails reach max_fails', { maxFails: 3, fails: 3, online: false }],
        ['uses one fail by default', { passive: true, fails: 1, online: false }],
        ['stays online below max_fails', { maxFails: 3, fails: 2, online: true }],
        ['stays online when missing from the pool', { maxFails: 1, online: true }],
    ])('%s', async (_, { listening = true, maxFails, passive = maxFails !== undefined, fails, online }) => {
        const server = createServer(socket => socket.destroy()).listen(0, '127.0.0.1');
        await once(server, 'listening');
        const dial = `127.0.0.1:${listening ? server.address().port : 1}`;
        caddyUpstreamPool.mockResolvedValue(fails === undefined ? [] : [{ address: dial, num_requests: 0, fails }]);
        try {
            const [check] = await checkInstanceUpstreams('http://passive:2019', { srv0: { routes: [{ handle: [{
                handler: 'reverse_proxy', upstreams: [{ dial }],
                ...(passive && { health_checks: { passive: { fail_duration: '30s', ...(maxFails && { max_fails: maxFails }) } } }),
            }] }] } });
            expect(check.online).toBe(online);
        } finally {
            server.close();
        }
    });
});

describe('getHost', () => {
    it('returns the first host from match', () => {
        const route = { match: [{ host: ['app.example.com'] }] };
        expect(getHost(route)).toBe('app.example.com');
    });

    it('returns null when no host matcher', () => {
        const route = { match: [{ path: ['/api/*'] }] };
        expect(getHost(route)).toBeNull();
    });

    it('returns null when no match', () => {
        expect(getHost({})).toBeNull();
    });
});

describe('resultsByUpstream', () => {
    it('collapses routes sharing an upstream into one result', () => {
        const checks = [
            { domain: 'a.example.com', upstream: 'app:3000', online: true },
            { domain: 'b.example.com', upstream: 'app:3000', online: true },
            { domain: 'c.example.com', upstream: 'other:4000', online: false },
        ];
        expect(resultsByUpstream(checks)).toEqual([
            { target: 'app:3000', online: true, label: 'a.example.com, b.example.com (app:3000)' },
            { target: 'other:4000', online: false, label: 'c.example.com (other:4000)' },
        ]);
    });

    it('is offline if any route saw the upstream offline', () => {
        const checks = [
            { upstream: 'app:3000', online: true },
            { upstream: 'app:3000', online: false },
            { upstream: 'app:3000', online: true },
        ];
        expect(resultsByUpstream(checks)).toEqual([{ target: 'app:3000', online: false, label: 'app:3000' }]);
    });

    it('returns nothing for no checks', () => {
        expect(resultsByUpstream([])).toEqual([]);
    });
});

describe('checkInstanceUpstreams', () => {
    // Passive health checks make the pool worth reading; nothing listens on port 1
    const servers = { srv0: { routes: [{ match: [{ host: ['app.example.com'] }], handle: [{
        handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:1' }], health_checks: { passive: { fail_duration: '30s' } },
    }] }] } };

    it('logs an unreadable upstream pool once per outage', async () => {
        const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
        const info = vi.spyOn(logger, 'info').mockImplementation(() => {});
        const outage = () => warn.mock.calls.filter(([text]) => text.includes('upstream pool unavailable')).length;
        caddyUpstreamPool.mockRejectedValue(new Error('connect ECONNREFUSED'));
        await checkInstanceUpstreams('http://pool-outage:2019', servers);
        await checkInstanceUpstreams('http://pool-outage:2019', servers);
        expect(outage()).toBe(1);
        caddyUpstreamPool.mockResolvedValue([]);
        await checkInstanceUpstreams('http://pool-outage:2019', servers);
        expect(info).toHaveBeenCalledWith('Caddy upstream pool readable again', { adminUrl: 'http://pool-outage:2019' });
        caddyUpstreamPool.mockRejectedValue(new Error('connect ECONNREFUSED'));
        await checkInstanceUpstreams('http://pool-outage:2019', servers);
        expect(outage()).toBe(2);
        warn.mockRestore();
        info.mockRestore();
    });

    it('logs why an upstream became unreachable, once, and when it recovers', async () => {
        const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
        const info = vi.spyOn(logger, 'info').mockImplementation(() => {});
        const server = createServer(socket => socket.destroy());
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const { port } = server.address();
        const upstream = `127.0.0.1:${port}`;
        const direct = { srv0: { routes: [{ handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: upstream }] }] }] } };
        const adminUrl = 'http://dial-transitions:2019';
        const unreachable = () => warn.mock.calls.filter(([text]) => text === 'Upstream unreachable');

        expect((await checkInstanceUpstreams(adminUrl, direct))[0].online).toBe(true);
        server.close();
        await once(server, 'close');
        expect((await checkInstanceUpstreams(adminUrl, direct))[0].online).toBe(false);
        expect((await checkInstanceUpstreams(adminUrl, direct))[0].online).toBe(false);
        expect(unreachable()).toEqual([['Upstream unreachable', { adminUrl, upstream, error: 'ECONNREFUSED', elapsedMs: expect.any(Number) }]]);
        expect(info).not.toHaveBeenCalledWith('Upstream reachable again', expect.anything());

        server.listen(port, '127.0.0.1');
        await once(server, 'listening');
        expect((await checkInstanceUpstreams(adminUrl, direct))[0].online).toBe(true);
        expect(info).toHaveBeenCalledWith('Upstream reachable again', { adminUrl, upstream });
        server.close();
        warn.mockRestore();
        info.mockRestore();
    });
});

describe('health check perspective', () => {
    function serverConfig(dial, active) {
        return { srv0: { routes: [{ handle: [{
            handler: 'reverse_proxy', health_checks: { active }, upstreams: [{ dial }],
        }] }] } };
    }

    it('reports Caddy reaching a target that the UI backend cannot dial', async () => {
        const dial = '127.0.0.1:1';
        caddyMetrics.mockResolvedValue(`caddy_reverse_proxy_upstreams_healthy{upstream="${dial}"} 1`);
        const rows = await checkInstanceUpstreams('http://test', serverConfig(dial, { uri: '/ready' }));
        expect(rows).toMatchObject([{ online: true, source: 'caddy-active' }]);
    });

    it('reports an unhealthy application even when the backend can open the TCP port', async () => {
        const server = createServer(socket => socket.end()).listen(0, '127.0.0.1');
        await once(server, 'listening');
        try {
            const dial = `127.0.0.1:${server.address().port}`;
            caddyMetrics.mockResolvedValue(`caddy_reverse_proxy_upstreams_healthy{upstream="${dial}"} 0`);
            const rows = await checkInstanceUpstreams('http://test', serverConfig(dial, { port: 8080 }));
            expect(rows).toMatchObject([{ online: false, source: 'caddy-active' }]);
            expect(resultsByUpstream(rows)[0].failure).toContain('Caddy');
        } finally {
            await new Promise(resolve => server.close(resolve));
        }
    });

    it.each([0, 1])('bridges a reload gap for gauge %i for at most 15s after the first miss', async value => {
        const dial = '127.0.0.1:1';
        const config = serverConfig(dial, { uri: '/ready' });
        const check = () => checkInstanceUpstreams('http://reload', config);
        const active = { source: 'caddy-active', online: Boolean(value) };
        const clock = vi.spyOn(Date, 'now');
        try {
            clock.mockReturnValue(1000);
            caddyMetrics.mockResolvedValue(`caddy_reverse_proxy_upstreams_healthy{upstream="${dial}"} ${value}`);
            expect(await check()).toMatchObject([active]);
            caddyMetrics.mockResolvedValue('');
            clock.mockReturnValue(31000);
            expect(await check()).toMatchObject([active]);
            clock.mockReturnValue(45999);
            expect(await check()).toMatchObject([active]);
            clock.mockReturnValue(46000);
            expect(await check()).toMatchObject([{ source: 'backend-tcp' }]);
        } finally {
            clock.mockRestore();
        }
    });

    it.each(['missing sample', 'metrics unavailable', 'inactive policy', 'shared with error handler'])(
        'keeps TCP failure diagnostics for %s', async reason => {
            const dial = '127.0.0.1:1';
            const config = serverConfig(dial, reason === 'inactive policy' ? { interval: '10s' } : { uri: '/ready' });
            caddyMetrics.mockReset().mockResolvedValue(`caddy_reverse_proxy_upstreams_healthy{upstream="${dial}"} 1`);
            if (reason === 'missing sample') {
                caddyMetrics.mockResolvedValue('caddy_reverse_proxy_upstreams_healthy{upstream="another:80"} 1');
            } else if (reason === 'metrics unavailable') {
                caddyMetrics.mockRejectedValue(new Error('metrics unavailable'));
            } else if (reason === 'shared with error handler') {
                config.srv0.errors = { routes: serverConfig(dial).srv0.routes };
            }
            const rows = await checkInstanceUpstreams('http://fallback', config);
            expect(rows).toMatchObject([{ online: false, source: 'backend-tcp', failure: 'TCP from caddy-ui: ECONNREFUSED' }]);
            expect(resultsByUpstream(rows)[0].failure).toBe(rows[0].failure);
            expect(caddyMetrics).toHaveBeenCalledTimes(['inactive policy', 'shared with error handler'].includes(reason) ? 0 : 1);
        });
});
