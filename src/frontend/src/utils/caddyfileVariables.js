// {$VAR} completions for the Caddyfile editors, from the environment's
// variable names and the references already in the file. Kept apart from
// caddyfileCompletions.js so it doesn't need the generated caddyfileMode.js.

import { pickedCompletion } from '@codemirror/autocomplete';
import { structureOf } from './caddyfileStructure.js';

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
