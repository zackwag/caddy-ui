import { afterEach, describe, expect, it } from 'vitest';
import { getAvailableFonts, getEnabledLanguages, normalizeLanguageSetting } from '../src/languages.js';

const ORIGINAL_LANGUAGES = process.env.CADDY_UI_ADDITIONAL_LANGUAGES;

afterEach(() => {
    if (ORIGINAL_LANGUAGES === undefined) {
        delete process.env.CADDY_UI_ADDITIONAL_LANGUAGES;
    } else {
        process.env.CADDY_UI_ADDITIONAL_LANGUAGES = ORIGINAL_LANGUAGES;
    }
});

describe('language configuration', () => {
    it('always enables English, and nothing beyond the reviewed set without opt-in', () => {
        delete process.env.CADDY_UI_ADDITIONAL_LANGUAGES;

        expect(getEnabledLanguages()).toEqual(['en', 'ar', 'de']);
        expect(normalizeLanguageSetting(' EN ')).toBe('en');
        expect(normalizeLanguageSetting('es-mx')).toBeUndefined();
    });

    it('appends configured languages lowercased and deduplicated, skipping ones already enabled', () => {
        delete process.env.CADDY_UI_ADDITIONAL_LANGUAGES;
        const reviewed = getEnabledLanguages();
        process.env.CADDY_UI_ADDITIONAL_LANGUAGES = ['FR', 'fr', ...reviewed.map(lang => lang.toUpperCase()), ...reviewed].join(', ');

        expect(getEnabledLanguages()).toEqual([...reviewed, 'fr']);
    });

    it('accepts region subtags and ignores invalid language values', () => {
        process.env.CADDY_UI_ADDITIONAL_LANGUAGES = 'de-DE, es-MX, 1x, german, , de';

        expect(getEnabledLanguages().slice(-2)).toEqual(['de-de', 'es-mx']);
    });

    it('offers the bundled Arabic font', () => {
        expect(getAvailableFonts()).toEqual(['ar']);
    });

    it('accepts only null or an enabled language as the saved language setting', () => {
        process.env.CADDY_UI_ADDITIONAL_LANGUAGES = 'fr';

        expect(normalizeLanguageSetting(null)).toBeNull();
        expect(normalizeLanguageSetting(' FR ')).toBe('fr');
        expect(normalizeLanguageSetting('en')).toBe('en');
        expect(normalizeLanguageSetting('es-mx')).toBeUndefined();
        expect(normalizeLanguageSetting(1)).toBeUndefined();
        expect(normalizeLanguageSetting({})).toBeUndefined();
    });
});
