import { rm, writeFile } from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { INSTANCE_FIELDS, isRemoteInstance, addInstance, loadInstances } from '../src/instances.js';
import { serverIdsFromConfig } from '../src/routeConfig.js';

const instancesDirectory = await vi.hoisted(async () => {
    const { mkdtemp } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const directory = await mkdtemp(join(tmpdir(), 'caddy-ui-instances-'));
    process.env.INSTANCES_PATH = join(directory, 'instances.json');
    return directory;
});
afterAll(async () => {
    await rm(instancesDirectory, { recursive: true, force: true });
    delete process.env.INSTANCES_PATH;
});

describe('serverIdsFromConfig', () => {
    it('returns sorted server IDs', () => {
        expect(serverIdsFromConfig({ srv1: {}, srv0: {}, remaining_auto_https_redirects: {} }))
            .toEqual(['remaining_auto_https_redirects', 'srv0', 'srv1']);
    });

    it('returns an empty list when no http app is configured', () => {
        expect(serverIdsFromConfig(null)).toEqual([]);
        expect(serverIdsFromConfig(undefined)).toEqual([]);
    });

    it('ignores non-object responses', () => {
        expect(serverIdsFromConfig('oops')).toEqual([]);
        expect(serverIdsFromConfig([])).toEqual([]);
    });
});

describe('remote instance fields', () => {
    beforeEach(async () => {
        await writeFile(process.env.INSTANCES_PATH, JSON.stringify([]));
        await loadInstances();
    });

    it('normalizes a remote instance with backendUrl and remoteInstanceId', async () => {
        const instance = await addInstance({
            id: 'remote-1',
            name: 'Remote',
            adminUrl: 'http://unused:2019',
            backendUrl: 'https://remote.example.com:3001',
            remoteInstanceId: 'default',
        });
        expect(instance.backendUrl).toBe('https://remote.example.com:3001');
        expect(instance.remoteInstanceId).toBe('default');
    });

    it('lets every field but the id be set through the API', async () => {
        const instance = await addInstance({ id: 'local', name: 'Local', adminUrl: 'http://caddy:2019' });
        expect(Object.keys(instance).sort()).toEqual(['id', ...INSTANCE_FIELDS].sort());
    });

    it('defaults backendUrl and remoteInstanceId to empty string', async () => {
        const instance = await addInstance({
            id: 'local',
            name: 'Local',
            adminUrl: 'http://caddy:2019',
        });
        expect(instance.backendUrl).toBe('');
        expect(instance.remoteInstanceId).toBe('');
    });

    it('isRemoteInstance returns true for remote, false for local', async () => {
        const remote = await addInstance({
            id: 'r1',
            name: 'Remote',
            adminUrl: 'http://unused:2019',
            backendUrl: 'https://remote.example.com:3001',
        });
        const local = await addInstance({
            id: 'l1',
            name: 'Local',
            adminUrl: 'http://caddy:2019',
        });
        expect(isRemoteInstance(remote)).toBe(true);
        expect(isRemoteInstance(local)).toBe(false);
    });

    it('validates backendUrl when provided', async () => {
        await expect(addInstance({
            id: 'bad',
            name: 'Bad',
            adminUrl: 'http://caddy:2019',
            backendUrl: 'not-a-url',
        })).rejects.toThrow();
    });
});
