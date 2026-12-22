import { describe, expect, it } from 'vitest';
import { extractTitleComment, injectTitleComment, parseCaddyfileTitles } from '../src/caddyfileTitles.js';

const env = { APP_DOMAIN: 'app.example.com' };

describe('parseCaddyfileTitles', () => {
    it('reads the first comment of each site block', () => {
        const caddyfile = '{\n\t# not a site\n}\n\n{$APP_DOMAIN} {\n\t# App\n\t# second comment\n\trespond "ok"\n}\n\nplain.example.com {\n\trespond "ok"\n\t# too late\n}\n';
        expect(parseCaddyfileTitles(caddyfile, env)).toEqual({ 'app.example.com': 'App' });
    });

    it('keeps literal braces and heredoc contents out of block boundaries', () => {
        const caddyfile = 'first.example.com {\n\t# First\n\trespond <<BODY\n}\nfake.example.com {\n# Fake\nBODY\n}\n\nsecond.example.com {\n\t# Second\n\trespond "}"\n}\n\nthird.example.com {\n\t# Third\n}\n';
        expect(parseCaddyfileTitles(caddyfile, env)).toEqual({
            'first.example.com': 'First', 'second.example.com': 'Second', 'third.example.com': 'Third',
        });
    });
});

describe('editing a title', () => {
    it.each([
        ['a plain block', 'app.example.com {\n\trespond "ok"\n}'],
        ['a comment on the opening line', 'app.example.com { # note\n\thandle {\n\t\trespond "ok"\n\t}\n}'],
        ['an address over several lines', 'a.example.com,\nb.example.com {\n\trespond "ok"\n}'],
        ['CRLF line endings', 'app.example.com {\r\n\trespond "ok"\r\n}'],
    ])('adds one to %s and takes it out again', (_name, block) => {
        const titled = injectTitleComment(block, ' App ');
        expect(titled).toContain('\n\t# App\n');
        expect(extractTitleComment(titled)).toEqual({ title: 'App', content: block });
    });

    it("doesn't take a nested block's comment for the title", () => {
        const block = 'app.example.com {\n\thandle {\n\t\t# only here\n\t\trespond "ok"\n\t}\n}';
        expect(extractTitleComment(block)).toEqual({ title: '', content: block });
        expect(parseCaddyfileTitles(block, env)).toEqual({});
    });

    it('leaves content it cannot place a title in as it is', () => {
        for (const content of ['app.example.com {', 'app.example.com {}', 'respond "ok"']) {
            expect(injectTitleComment(content, 'App')).toBe(content);
        }
    });
});
