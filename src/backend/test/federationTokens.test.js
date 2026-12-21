import { rm } from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const directory = await vi.hoisted(async () => {
    const { mkdtemp } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'caddy-ui-federation-'));
    process.env.FEDERATION_TOKENS_PATH = join(dir, 'federation-tokens.json');
    return dir;
});

const { loadFederationTokens, getFederationToken, setFederationToken, removeFederationToken } = await import('../src/federationTokens.js');

afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
    delete process.env.FEDERATION_TOKENS_PATH;
});

beforeEach(async () => {
    await loadFederationTokens();
});

describe('federationTokens', () => {
    it('stores and retrieves a federation token', async () => {
        const token = 'cui_' + 'a'.repeat(43);
        await setFederationToken('remote-1', token);
        expect(getFederationToken('remote-1')).toBe(token);
    });

    it('returns null for unknown instance', () => {
        expect(getFederationToken('nonexistent')).toBeNull();
    });

    it('removes a federation token', async () => {
        const token = 'cui_' + 'b'.repeat(43);
        await setFederationToken('remote-2', token);
        expect(getFederationToken('remote-2')).toBe(token);
        await removeFederationToken('remote-2');
        expect(getFederationToken('remote-2')).toBeNull();
    });

    it('rejects tokens with invalid format', async () => {
        await expect(setFederationToken('remote-3', 'bad-token')).rejects.toThrow();
    });

    it('survives removal of a nonexistent token', async () => {
        await removeFederationToken('never-existed');
        expect(getFederationToken('never-existed')).toBeNull();
    });
});
