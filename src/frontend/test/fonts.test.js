import { describe, expect, it, vi } from 'vitest';
import { createFontLoader } from '../src/i18n/fonts.js';

describe('optional font loading', () => {
    it('loads only the selected language\'s font, sharing concurrent and repeated loads', async () => {
        const load = vi.fn().mockResolvedValue({});
        const fonts = createFontLoader({ ar: load });
        await fonts.load('en');
        await fonts.load('__proto__');
        expect(load).not.toHaveBeenCalled();
        await Promise.all([fonts.load('ar'), fonts.load('ar')]);
        await fonts.load('ar');
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('retains system fallback on failure, reports once and permits a later retry', async () => {
        const load = vi.fn().mockRejectedValueOnce(new Error('CSS download failed')).mockResolvedValue({});
        const warn = vi.fn();
        const fonts = createFontLoader({ ar: load }, warn);
        await Promise.all([fonts.load('ar'), fonts.load('ar')]);
        expect(warn).toHaveBeenCalledTimes(1);
        await fonts.load('ar');
        expect(load).toHaveBeenCalledTimes(2);
    });
});
