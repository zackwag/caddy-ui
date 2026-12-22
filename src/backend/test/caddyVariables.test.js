import { beforeEach, describe, expect, it, vi } from 'vitest';

const { readSiteEnv, readContainerFile } = vi.hoisted(() => ({ readSiteEnv: vi.fn(), readContainerFile: vi.fn() }));
vi.mock('../src/caddyfileChange.js', () => ({ readSiteEnv }));
vi.mock('../src/containerFs.js', () => ({ readContainerFile }));
const { caddyVariableNames } = await import('../src/caddyVariables.js');

describe('caddyVariableNames', () => {
    beforeEach(() => {
        readSiteEnv.mockReset().mockResolvedValue({ PATH: '/bin', DOMAIN: 'example.com' });
        readContainerFile.mockReset().mockResolvedValue('UPSTREAM=1\nDOMAIN=example.com\n');
    });

    it('merges the container environment with the env file in Docker mode', async () => {
        expect(await caddyVariableNames({ containerName: 'caddy', envPath: '/etc/caddy/caddy.env' })).toEqual(['DOMAIN', 'PATH', 'UPSTREAM']);
        expect(readContainerFile).toHaveBeenCalledWith('caddy', '/etc/caddy/caddy.env');
    });

    it('reads only the container environment without an env file', async () => {
        expect(await caddyVariableNames({ containerName: 'caddy', envPath: '' })).toEqual(['DOMAIN', 'PATH']);
        expect(readContainerFile).not.toHaveBeenCalled();
    });

    it('reads assignments from the env file, skipping comments, blanks and other lines', async () => {
        readContainerFile.mockResolvedValue('# comment\nA=1\n  export B = two\nC=\n\n#D=4\nnot a line\nE_2="x=y"\n1BAD=3\n');
        expect(await caddyVariableNames({ containerName: '', envPath: '/etc/caddy/caddy.env' })).toEqual(['A', 'B', 'C', 'E_2']);
    });

    it('reads only the env file in local mode', async () => {
        expect(await caddyVariableNames({ containerName: '', envPath: '/etc/caddy/caddy.env' })).toEqual(['DOMAIN', 'UPSTREAM']);
        expect(readSiteEnv).not.toHaveBeenCalled();
    });
});
