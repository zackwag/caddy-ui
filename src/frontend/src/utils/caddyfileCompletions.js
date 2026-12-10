// Context-sensitive Caddyfile directive completions. Offers directives,
// global options or subdirectives depending on where the caret sits, and
// nothing inside comments, quoted tokens or heredocs. Vocabulary is
// imported from the generated caddyfileMode.js (single source of truth).
// Snippet completions with tab stops are mixed in from caddyfileSnippets.js.

import { pickedCompletion, snippetCompletion } from '@codemirror/autocomplete';
import { DIRECTIVES, GLOBAL_OPTIONS, SUBDIRECTIVES } from '../lib/caddyfileMode.js';
import { contextKind, isLiteralAt, structureOf } from './caddyfileStructure.js';
import { snippetsForContext, snippetText } from './caddyfileSnippets.js';

/* eslint-disable i18next/no-literal-string -- CodeMirror completion metadata, not UI copy */

function toCompletions(words, type) {
    return words.map(label => ({ label, type }));
}

const directiveCompletions = toCompletions([...DIRECTIVES], 'keyword');
const globalCompletions = toCompletions([...GLOBAL_OPTIONS], 'keyword');
const subdirectiveCompletions = toCompletions([...SUBDIRECTIVES], 'property');

// Snippet completions built once per context from the curated templates.
// Each gets a `detail` suffix and a negative boost so it sorts after the
// plain directive name, letting the user discover it without it jumping
// ahead of the exact match. Site blocks (context 'none') are skipped:
// they don't start with a directive keyword, so the context menu is the
// better insertion path.
function buildSnippetCompletions(kind) {
    const completions = [];
    for (const cat of snippetsForContext(kind)) {
        for (const snippet of cat.snippets) {
            // The label is the first word of the template so it matches
            // when the user types a directive name.
            const label = snippetText(snippet).split(/[\s\n{]/)[0];
            // The `#{0}` exit stop keeps the last field inside the active
            // snippet, so Shift+Tab can still return from it.
            completions.push(snippetCompletion(`${snippet.template}#{0}`, {
                label,
                detail: ` — ${snippet.key}`,
                type: 'text',
                boost: -1,
            }));
        }
    }
    return completions;
}

const snippetsByContext = {
    directive: buildSnippetCompletions('directive'),
    global: buildSnippetCompletions('global'),
};

/* eslint-enable i18next/no-literal-string */

function vocabularyFor(kind) {
    if (kind === 'global') {
        return globalCompletions;
    }
    if (kind === 'directive') {
        return directiveCompletions;
    }
    if (kind === 'subdirective') {
        return subdirectiveCompletions;
    }
    return [];
}

export function caddyfileCompletionSource(context) {
    const { state, pos } = context;
    const word = context.matchBefore(/[a-zA-Z_]\w*/);
    if (!word && !context.explicit) {
        return null;
    }

    const structure = structureOf(state.doc);
    if (isLiteralAt(structure, pos)) {
        return null;
    }

    // Both typed and empty prefixes must be the first token on the line.
    // Ctrl+Space after a directive's arguments isn't a name completion.
    const from = word ? word.from : pos;
    const line = state.doc.lineAt(pos);
    if (state.doc.sliceString(line.from, from).trim().length > 0) {
        return null;
    }

    const kind = contextKind(structure, state.doc.toString(), pos);
    const vocab = vocabularyFor(kind);
    const snippets = snippetsByContext[kind] ?? [];
    const options = [...vocab, ...snippets];
    if (!options.length) {
        return null;
    }

    return {
        from,
        options,
        validFor: /^[a-zA-Z_]\w*$/,
    };
}

// Whether `pos` is inside a `#` comment, where Caddy substitutes nothing.
export function isCommentAt({ literals }, doc, pos) {
    return literals.some(({ from, to }) => from < pos && pos <= to && doc.sliceString(from, from + 1) === '#');
}

// `known` plus the names the document already references as {$NAME} or
// {$NAME:default}, so completions still work when the environment can't be read.
export function variableNames(text, known) {
    const names = new Set(known);
    for (const [, name] of text.matchAll(/\{\$(\w+)/g)) {
        names.add(name);
    }
    return [...names].sort();
}

// Completes {$VAR} references from `$`, either after `{` or at the start of a
// token: elsewhere `$` is usually a regular expression anchor. Accepting one
// leaves the caret after its closing brace, adding the brace when it's missing.
export function variableCompletionSource(getVariables) {
    return (context) => {
        const match = context.matchBefore(/(?:\{|^|\s)\$\w*$/);
        if (!match) {
            return null;
        }
        const { state, pos } = context;
        if (isCommentAt(structureOf(state.doc), state.doc, pos)) {
            return null;
        }
        const from = match.from + match.text.indexOf('$');
        const braced = state.doc.sliceString(from - 1, from) === '{';
        // Without the reference being typed, which would offer its own prefix.
        const others = state.doc.sliceString(0, from) + state.doc.sliceString(pos);
        const options = variableNames(others, getVariables()).map(name => ({
            label: `$${name}`,
            // eslint-disable-next-line i18next/no-literal-string -- CodeMirror completion type, not UI copy
            type: 'variable',
            apply(view, completion, applyFrom, applyTo) {
                const closing = braced && view.state.doc.sliceString(applyTo, applyTo + 1) === '}';
                const insert = `${braced ? '' : '{'}$${name}}`;
                view.dispatch({
                    changes: { from: applyFrom, to: closing ? applyTo + 1 : applyTo, insert },
                    selection: { anchor: applyFrom + insert.length },
                    annotations: pickedCompletion.of(completion),
                    // eslint-disable-next-line i18next/no-literal-string -- CodeMirror user event name, not UI copy
                    userEvent: 'input.complete',
                });
            },
        }));
        if (!options.length) {
            return null;
        }
        return { from, options, validFor: /^\$\w*$/ };
    };
}
