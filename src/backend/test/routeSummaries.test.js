import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { markConfigChanged } from '../src/caddy.js';
import { getSiteAddresses } from '../src/observations.js';
import { buildReverseProxyRoute } from '../src/reverseProxyRoute.js';
import { summarizeRoute } from '../src/routeSummaries.js';

const server = { listen: [':443'] };
const sites = new Set(['app.example.com', 'a.example.com, b.example.com']);
const proxy = (host, dial) => ({
    match: [{ host: [].concat(host) }],
    handle: [{ handler: 'subroute', routes: [{ handle: [{ handler: 'reverse_proxy', upstreams: [{ dial }] }] }] }],
});

describe('summarizeRoute', () => {
    it('describes a UI-managed route with the values its form edits', () => {
        const route = buildReverseProxyRoute({ id: 'r1', domain: 'new.example.com', upstream: '10.0.0.5:8080', stripPrefix: '/api' });
        expect(summarizeRoute('srv0', server, route, sites)).toEqual({
            server: 'srv0',
            hosts: ['new.example.com'],
            upstreams: ['10.0.0.5:8080'],
            check: { host: 'new.example.com', scheme: 'https', port: 443 },
            source: 'managed',
            managed: { id: 'r1', domain: 'new.example.com', upstream: '10.0.0.5:8080', stripPrefix: '/api' },
            operations: ['edit', 'delete'],
        });
    });

    it('offers site-block edits for a route a Caddyfile site serves', () => {
        expect(summarizeRoute('srv0', server, proxy('app.example.com', 'app:80'), sites))
            .toMatchObject({ source: 'caddyfile', managed: null, upstreams: ['app:80'], operations: ['edit', 'delete', 'maintenance'] });
        expect(summarizeRoute('srv0', server, proxy(['a.example.com', 'b.example.com'], 'ab:80'), sites).source).toBe('caddyfile');
    });

    it('leaves a route read-only when no site block serves it', () => {
        expect(summarizeRoute('srv0', server, proxy('api-loaded.example.com', 'x:80'), sites))
            .toMatchObject({ source: 'config', operations: [] });
        expect(summarizeRoute('srv0', server, { handle: [] }, sites))
            .toMatchObject({ hosts: [], check: null, source: 'config', operations: [] });
    });

    it('leaves a route read-only when the Caddyfile could not be read', () => {
        expect(summarizeRoute('srv0', server, proxy('app.example.com', 'app:80'), null))
            .toMatchObject({ source: 'unknown', operations: [] });
    });

    it('reports no check target where route checks skip the route', () => {
        expect(summarizeRoute('srv0', server, proxy('*.example.com', 'x:80'), sites).check).toBeNull();
        expect(summarizeRoute('srv0', server, proxy('{$HOST}', 'x:80'), sites).check).toBeNull();
        expect(summarizeRoute('srv0', { listen: ['udp/:443'] }, proxy('app.example.com', 'x:80'), sites).check).toBeNull();
        expect(summarizeRoute('srv1', { listen: [':80'] }, proxy('app.example.com', 'x:80'), sites).check)
            .toEqual({ host: 'app.example.com', scheme: 'http', port: 80 });
    });
});

describe('getSiteAddresses', () => {
    it('reads the Caddyfile once per servers observation', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'caddy-ui-sites-'));
        try {
            const instance = { id: 'sites', name: 'Sites', adminUrl: 'http://sites.test:2019', configPath: join(dir, 'Caddyfile'), containerName: '' };
            await writeFile(instance.configPath, 'a.example.com {\n}\n');
            const servers = {};
            expect(await getSiteAddresses(instance, servers)).toEqual(new Set(['a.example.com']));

            await writeFile(instance.configPath, 'b.example.com {\n}\n');
            expect(await getSiteAddresses(instance, servers)).toEqual(new Set(['a.example.com']));
            // A new config read, or a write through caddy-ui, reads it again
            expect(await getSiteAddresses(instance, {})).toEqual(new Set(['b.example.com']));
            await writeFile(instance.configPath, 'c.example.com {\n}\n');
            const latest = {};
            await getSiteAddresses(instance, latest);
            markConfigChanged(instance.adminUrl);
            await writeFile(instance.configPath, 'd.example.com {\n}\n');
            expect(await getSiteAddresses(instance, latest)).toEqual(new Set(['d.example.com']));

            await rm(instance.configPath);
            expect(await getSiteAddresses(instance, {})).toBeNull();
        } finally {
            await rm(dir, { recursive: true, force: true });
        }
    });
});
