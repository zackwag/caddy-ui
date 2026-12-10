import { CompletionContext } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { variableCompletionSource, variableNames } from '../src/utils/caddyfileCompletions.js';

const source = variableCompletionSource(() => ['UPSTREAM_KOMODO', 'DOMAIN']);

// The completion result at `|` in `text`, with the marker removed.
function completeAt(text) {
    const pos = text.indexOf('|');
    const doc = text.slice(0, pos) + text.slice(pos + 1);
    const state = EditorState.create({ doc, selection: { anchor: pos } });
    return { state, result: source(new CompletionContext(state, pos, false)) };
}

// The document after accepting `label` at `|`, with `|` marking the caret.
function accept(text, label) {
    const { state, result } = completeAt(text);
    // Just enough of an EditorView for `apply`, which only reads state and dispatches.
    const view = { state, dispatch(spec) { this.state = this.state.update(spec).state; } };
    const option = result.options.find(o => o.label === label);
    option.apply(view, option, result.from, state.selection.main.head);
    const { doc, selection } = view.state;
    const out = doc.toString();
    return out.slice(0, selection.main.head) + '|' + out.slice(selection.main.head);
}

describe('variableNames', () => {
    it('merges known names with references in the file, sorted and unique', () => {
        expect(variableNames('a.{$DOMAIN} {\n\trespond {$GREETING:hi}\n}', ['UPSTREAM', 'DOMAIN']))
            .toEqual(['DOMAIN', 'GREETING', 'UPSTREAM']);
    });
});

describe('variableCompletionSource', () => {
    it('offers variables after {$', () => {
        const { result } = completeAt('blog.{$|} {\n}');
        expect(result.options.map(o => o.label)).toEqual(['$DOMAIN', '$UPSTREAM_KOMODO']);
    });

    it('offers references elsewhere in the file but not the one being typed', () => {
        const { result } = completeAt('a {\n\trespond {$GREETING}\n\trespond {$GR|}\n}');
        expect(result.options.map(o => o.label)).toEqual(['$DOMAIN', '$GREETING', '$UPSTREAM_KOMODO']);
    });

    it('offers variables for $ at the start of a token', () => {
        expect(completeAt('a {\n\treverse_proxy $UP|\n}').result).not.toBeNull();
    });

    it('ignores $ inside a token, such as a regular expression anchor', () => {
        expect(completeAt('a {\n\t@m path_regexp ^/a/(b)$|\n}').result).toBeNull();
    });

    it('ignores comments', () => {
        expect(completeAt('a {\n\t# use {$|\n}').result).toBeNull();
    });

    it('offers variables inside quoted text, which Caddy substitutes', () => {
        expect(completeAt('a {\n\trespond "{$|"\n}').result).not.toBeNull();
    });

    it('completes inside an auto-closed brace and steps past it', () => {
        expect(accept('blog.{$UP|} {\n}', '$UPSTREAM_KOMODO')).toBe('blog.{$UPSTREAM_KOMODO}| {\n}');
    });

    it('adds the closing brace when it is missing', () => {
        expect(accept('a {\n\trespond "{$D|"\n}', '$DOMAIN')).toBe('a {\n\trespond "{$DOMAIN}|"\n}');
    });

    it('wraps a bare $ in braces', () => {
        expect(accept('a {\n\treverse_proxy $|\n}', '$UPSTREAM_KOMODO')).toBe('a {\n\treverse_proxy {$UPSTREAM_KOMODO}|\n}');
    });
});
