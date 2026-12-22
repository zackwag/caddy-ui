import { afterEach, describe, expect, it, vi } from 'vitest';
import { availableUpdate, channelOf, compareVersions, updateNotification } from '../src/updateCheck.js';

const manifest = {
    schema: 1,
    channels: {
        stable: { frontend: ['2.15.0', '2.13.0'], backend: ['2.15.0', '2.14.0'] },
        beta: { frontend: ['beta-ccc3333', 'beta-aaa1111'], backend: ['beta-ccc3333'] },
        edge: { frontend: ['edge-ddd4444', 'beta-ccc3333', 'edge-bbb2222'], backend: ['edge-eee5555'] },
    },
};

describe('compareVersions', () => {
    it('compares numerically, not lexically', () => {
        expect(compareVersions('2.14.0', '2.9.0')).toBeGreaterThan(0);
        expect(compareVersions('2.9.0', '2.14.0')).toBeLessThan(0);
        expect(compareVersions('v2.15.0', '2.15.0')).toBe(0);
    });

    it('treats unparseable versions as equal', () => {
        expect(compareVersions('dev', '2.15.0')).toBe(0);
    });
});

describe('channelOf', () => {
    it('maps APP_VERSION formats to channels', () => {
        expect(channelOf('2.15.0')).toBe('stable');
        expect(channelOf('beta-abc1234')).toBe('beta');
        expect(channelOf('edge-abc1234')).toBe('edge');
    });

    it('ignores dev and unknown builds', () => {
        expect(channelOf('dev')).toBeNull();
        expect(channelOf(null)).toBeNull();
        expect(channelOf('2.15')).toBeNull();
        expect(channelOf('edge-')).toBeNull();
    });
});

describe('availableUpdate', () => {
    it('offers a newer stable release', () => {
        expect(availableUpdate(manifest, 'backend', '2.14.0')).toBe('2.15.0');
        expect(availableUpdate(manifest, 'frontend', '2.9.0')).toBe('2.15.0');
    });

    it('stays quiet when current or ahead of the manifest', () => {
        expect(availableUpdate(manifest, 'backend', '2.15.0')).toBeNull();
        expect(availableUpdate(manifest, 'backend', '2.16.0')).toBeNull();
    });

    it('offers the latest beta/edge build when the running one is older in history', () => {
        expect(availableUpdate(manifest, 'frontend', 'edge-bbb2222')).toBe('edge-ddd4444');
        expect(availableUpdate(manifest, 'frontend', 'beta-aaa1111')).toBe('beta-ccc3333');
    });

    it('stays quiet for the latest or an unlisted beta/edge build', () => {
        expect(availableUpdate(manifest, 'frontend', 'edge-ddd4444')).toBeNull();
        expect(availableUpdate(manifest, 'backend', 'edge-fff6666')).toBeNull();
    });

    it('checks beta builds against the beta channel', () => {
        // beta-ccc3333 is also in edge history, but a beta build is compared
        // with beta, where it's still the latest
        expect(availableUpdate(manifest, 'frontend', 'beta-ccc3333')).toBeNull();
    });

    it('handles dev builds and missing data', () => {
        expect(availableUpdate(manifest, 'backend', 'dev')).toBeNull();
        expect(availableUpdate(null, 'backend', '2.14.0')).toBeNull();
        expect(availableUpdate({ schema: 1, channels: {} }, 'backend', '2.14.0')).toBeNull();
        expect(availableUpdate({ schema: 1, channels: { stable: { backend: [] } } }, 'backend', '2.14.0')).toBeNull();
    });
});

describe('the published manifest', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
        vi.resetModules();
    });

    it('supplies update info, and a later unusable one never replaces it', async () => {
        vi.useFakeTimers();
        vi.stubEnv('APP_VERSION', '2.14.0');
        vi.resetModules();
        const responses = [];
        vi.stubGlobal('fetch', vi.fn(async () => responses.shift()));
        const updates = await import('../src/updateCheck.js');
        expect(updates.getUpdateInfo('2.13.0')).toBeNull();

        const offered = { backend: '2.15.0', frontend: '2.15.0' };
        responses.push(Response.json(manifest));
        updates.startUpdateCheck();
        await vi.waitFor(() => expect(updates.getUpdateInfo('2.13.0')).toEqual(offered));

        const newer = { stable: { backend: ['3.0.0'], frontend: ['3.0.0'] } };
        for (const unusable of [
            Response.json(null), Response.json({ channels: newer }), Response.json({ schema: 2, channels: newer }),
            Response.json({ schema: 1 }), Response.json({ schema: 1, channels: newer }, { status: 500 }),
        ]) {
            responses.push(unusable);
            await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
            expect(responses).toEqual([]);
            expect(updates.getUpdateInfo('2.13.0')).toEqual(offered);
        }
    });
});

describe('updateNotification', () => {
    const running = { backend: '2.17.0', frontend: '2.17.0' };

    it('describes each stable component that is behind', () => {
        const n = updateNotification({ backend: '2.18.0', frontend: '2.18.0' }, running);
        expect(n.versions).toBe('backend 2.17.0 → 2.18.0, frontend 2.17.0 → 2.18.0');
        expect(n.releaseNotes).toContain('github.com/zackwag/caddy-ui/releases');
    });

    it('changes key when a newer release appears, so it notifies again', () => {
        const first = updateNotification({ backend: '2.18.0', frontend: null }, running);
        const second = updateNotification({ backend: '2.19.0', frontend: null }, running);
        expect(first.key).not.toBe(second.key);
    });

    it('skips edge/beta builds and up-to-date installs', () => {
        expect(updateNotification({ backend: 'edge-ddd4444', frontend: null }, { backend: 'edge-bbb2222' })).toBeNull();
        expect(updateNotification({ backend: null, frontend: null }, running)).toBeNull();
        expect(updateNotification(null, running)).toBeNull();
    });
});
