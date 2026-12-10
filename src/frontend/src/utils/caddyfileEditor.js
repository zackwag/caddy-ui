// The CodeMirror setup shared by the full Caddyfile editor and the route
// site-block editor, so both edit the same way. Components import this module
// dynamically, which keeps CodeMirror out of the main bundle.
import { acceptCompletion, autocompletion, clearSnippet, closeBrackets, closeCompletion, deleteBracketPair, nextSnippetField, prevSnippetField, snippetKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { StreamLanguage, bracketMatching, codeFolding, foldGutter, foldKeymap, foldService, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { EditorView, ViewPlugin, drawSelection, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers } from '@codemirror/view';
import { classHighlighter } from '@lezer/highlight';
import { caddyfile } from '../lib/caddyfileMode.js';
import { indentation, indentationKeymap, insertIndentation, insertNewlinePreservingIndent } from './caddyfileIndentation.js';
import { caddyfileCompletionSource } from './caddyfileCompletions.js';
import { isCommentAt, variableCompletionSource, variableNames } from './caddyfileVariables.js';
import { contextKind, foldRangeOf, isLiteralAt, structureOf } from './caddyfileStructure.js';
import { snippetsForContext, snippetText } from './caddyfileSnippets.js';

// Typing one of these inserts its closing partner, and typing that partner
// next to it steps over it. Quotes aren't paired: Caddyfile text uses them
// sparingly, and an apostrophe in `respond` text would gain a stray partner.
const BRACKET_PAIRS = new Map([['(', ')'], ['[', ']'], ['{', '}']]);
const BRACKETS = [...BRACKET_PAIRS.keys()];
const BRACKET_CHARACTERS = new Set([...BRACKETS, ...BRACKET_PAIRS.values()]);

// Inside a comment, quoted token or heredoc a bracket is text, so it's typed
// as is instead of being paired or stepping over an earlier completion. This
// includes pairs created before their surrounding text became a literal.
const literalBrackets = Prec.high(EditorView.inputHandler.of((view, from, to, text) => {
    if (!BRACKET_CHARACTERS.has(text) || !isLiteralAt(structureOf(view.state.doc), from)) {
        return false;
    }
    // eslint-disable-next-line i18next/no-literal-string -- CodeMirror user event name, not UI copy
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.type', scrollIntoView: true });
    return true;
}));

function deleteCodeBracketPair(view) {
    const { state } = view;
    // Ordinary Backspace must not require a full structure scan. Only inspect
    // context when every caret is between one of the configured bracket pairs.
    if (state.readOnly || !state.selection.ranges.every(range => range.empty && range.from > 0
        && BRACKET_PAIRS.get(state.doc.sliceString(range.from - 1, range.from)) === state.doc.sliceString(range.from, range.from + 1))) {
        return false;
    }
    const structure = structureOf(state.doc);
    if (state.selection.ranges.some(range => isLiteralAt(structure, range.from))) {
        return false;
    }
    return deleteBracketPair(view);
}

// Let the default Backspace delete one character in literals; paired deletion
// is only appropriate in code, regardless of how the pair was inserted.
// eslint-disable-next-line i18next/no-literal-string -- CodeMirror key name, not UI copy
const bracketKeymap = [{ key: 'Backspace', run: deleteCodeBracketPair }];

// Global, site, snippet, matcher and nested directive blocks fold from their
// opening line, using the same structure as indentation. A block needs at least
// one line between its braces to be worth folding.
const caddyfileFolding = foldService.of((state, lineStart) => {
    const line = state.doc.lineAt(lineStart);
    const range = foldRangeOf(structureOf(state.doc), line);
    return range && state.doc.lineAt(range.to).number > line.number + 1 ? range : null;
});

// CodeMirror's English fold labels, in the UI's language.
function editorPhrases(t) {
    /* eslint-disable i18next/no-literal-string -- CodeMirror phrase keys, not UI copy */
    return {
        'Fold line': t('caddyfile.foldBlock'),
        'Unfold line': t('caddyfile.unfoldBlock'),
        'folded code': t('caddyfile.foldedBlock'),
        'unfold': t('caddyfile.unfoldBlock'),
    };
    /* eslint-enable i18next/no-literal-string */
}

// Colors read from the CSS theme variables (see styles.js) rather than being
// hardcoded per theme here, so a new theme needs no changes in this file.
function editorTheme({ dark, padding }) {
    return EditorView.theme({
        '&': { background: 'var(--editor-bg)', color: 'var(--text)', fontSize: '13px', fontFamily: "'IBM Plex Mono', monospace" },
        '.cm-content': { padding, caretColor: 'var(--accent)', lineHeight: '1.7' },
        '.cm-gutters': { background: 'var(--editor-gutter)', color: 'var(--muted)', border: 'none', borderRight: '1px solid var(--editor-border)', paddingRight: '8px' },
        '.cm-activeLineGutter': { background: 'var(--editor-active-gutter)' },
        '.cm-activeLine': { background: 'var(--editor-active-line)' },
        '.cm-cursor': { borderLeftColor: 'var(--accent)' },
        '.cm-selectionBackground, ::selection': { background: 'var(--editor-selection) !important' },
        '.cm-line': { padding: '0 4px' },
        '.tok-keyword': { color: 'var(--accent)' },
        '.tok-string': { color: 'var(--warn)' },
        '.tok-comment': { color: 'var(--muted)', fontStyle: 'italic' },
        '.tok-number': { color: 'var(--accent2)' },
        '.tok-operator': { color: 'var(--text)' },
        '.tok-variableName': { color: 'var(--danger)' },
        '.tok-typeName': { color: 'var(--accent)' },
        '.tok-atom': { color: 'var(--warn)' },
        '.tok-propertyName': { color: 'var(--accent2)' },
        '.tok-variableName2': { color: 'var(--accent3)' },
        '& .cm-scroller': { overflow: 'auto' },
        '.cm-foldGutter .cm-gutterElement': { color: 'var(--muted)', padding: '0 4px', cursor: 'pointer' },
        '.cm-foldGutter .cm-gutterElement:hover': { color: 'var(--accent)' },
        '.cm-foldPlaceholder': { background: 'var(--editor-active-line)', border: '1px solid var(--editor-border)', color: 'var(--muted)', borderRadius: '3px', margin: '0 2px', padding: '0 4px' },
        '.cm-tooltip': { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' },
        '.cm-tooltip-autocomplete ul li': { padding: '2px 8px' },
        '.cm-tooltip-autocomplete ul li[aria-selected]': { background: 'var(--accent)', color: 'var(--on-accent)' },
    }, { dark });
}

// Save and quit handlers per editor. Vim ex commands are registered globally,
// so each command looks up the editor it was typed in.
const vimHandlers = new WeakMap();
let vimLoaded;
let vimEditorOf = () => null;

/* eslint-disable i18next/no-literal-string -- Vim command names and messages, shown in vim's own English like its built-in ones */
// In vim's message area, like its own errors. Throwing from a command would
// show the message too, but also surface as an uncaught page error.
function showVimMessage(cm, text) {
    const message = document.createElement('div');
    message.className = 'cm-vim-message';
    message.style.color = 'var(--danger)';
    message.textContent = text;
    cm.openNotification(message, { bottom: true, duration: 15000 });
}

// `:w` and `:wq` save, and `:x` saves only with changes. Where the editor can
// be closed (`onQuit`), saving is expected to close it, `:x` without changes
// just closes, and `:q` refuses to discard changes unless it's `:q!`.
function defineVimCommands(Vim) {
    const handlersOf = cm => vimHandlers.get(cm.cm6) ?? {};
    Vim.defineEx('write', 'w', cm => handlersOf(cm).onSave?.());
    Vim.defineEx('wq', 'wq', cm => handlersOf(cm).onSave?.());
    Vim.defineEx('xit', 'x', cm => {
        const { onSave, onQuit, isModified } = handlersOf(cm);
        if (!onQuit || isModified?.()) {
            onSave?.();
        } else {
            onQuit();
        }
    });
    Vim.defineEx('quit', 'q', (cm, params) => {
        const { onQuit, isModified } = handlersOf(cm);
        if (!onQuit) {
            showVimMessage(cm, `Not an editor command ":${params.input}"`);
        } else if (params.argString?.trim() !== '!' && isModified?.()) {
            showVimMessage(cm, 'E37: No write since last change (add ! to override)');
        } else {
            onQuit();
        }
    });
}
/* eslint-enable i18next/no-literal-string */

// Loaded only when vim mode is on, and its commands are registered once per page.
function loadVim() {
    vimLoaded ??= import('@replit/codemirror-vim').then(({ vim, Vim, CodeMirror, getCM }) => {
        vimEditorOf = getCM;
        defineVimCommands(Vim);
        // `o` and `O` open their line the way Enter does, so existing
        // indentation is kept and a new block is indented. Tagged like the
        // adapter's own newline, so undo groups it the same way.
        CodeMirror.commands.newlineAndIndent = cm => insertNewlinePreservingIndent({
            state: cm.cm6.state,
            // eslint-disable-next-line i18next/no-literal-string -- CodeMirror user event name, not UI copy
            dispatch: tr => cm.cm6.dispatch({ changes: tr.changes, selection: tr.selection, scrollIntoView: true, userEvent: 'input.type.compose.start' }),
        });
        return vim;
    });
    return vimLoaded;
}

// In vim's normal mode Tab is left to the browser, so it moves focus out of the
// editor instead of changing text. Insert mode and visual selections indent.
function vimLeavesTab(view) {
    const state = vimEditorOf(view)?.state.vim;
    return Boolean(state && !state.insertMode && !state.visualMode);
}

// Accept a completion and dismiss the tooltip so activateOnTyping doesn't
// re-trigger and interfere with snippet tab-stop navigation.
function acceptAndCloseCompletion(view) {
    if (!acceptCompletion(view)) {
        return false;
    }
    closeCompletion(view);
    return true;
}

// Tab tries: advance to the next snippet tab stop (takes priority so
// inserting a snippet that re-triggers autocomplete doesn't trap Tab),
// accept the highlighted autocomplete item, then fall back to
// indentation. Shift+Tab: previous snippet field, then dedent. In vim's
// normal mode none of these run, so Tab still leaves the editor.
const editorIndentationKeymap = indentationKeymap.map(binding => binding.run === insertIndentation ? {
    ...binding,
    run: view => !vimLeavesTab(view) && (nextSnippetField(view) || acceptAndCloseCompletion(view) || binding.run(view)),
    shift: view => !vimLeavesTab(view) && (prevSnippetField(view) || binding.shift(view)),
} : binding);

// Replaces the highest-precedence keymap CodeMirror installs while a snippet
// is active, so its Tab bindings follow the same vim rule.
const editorSnippetKeymap = snippetKeymap.of([
    // eslint-disable-next-line i18next/no-literal-string -- CodeMirror key name, not UI copy
    { key: 'Tab', run: view => !vimLeavesTab(view) && nextSnippetField(view), shift: view => !vimLeavesTab(view) && prevSnippetField(view) },
    // eslint-disable-next-line i18next/no-literal-string -- CodeMirror key name, not UI copy
    { key: 'Escape', run: clearSnippet },
]);

// `#` comments, used by vim's `gc`. Only while vim is on, so the plain editor's
// keymap is unchanged.
const vimLanguageData = EditorState.languageData.of(() => [{ commentTokens: { line: '#' } }]);

// ---------- Snippet context menu ----------

// Indents each line of `text` by `baseIndent`, except the first line (which
// is placed at the insertion point and inherits whatever indentation is there).
function indentSnippet(text, baseIndent) {
    const lines = text.split('\n');
    return lines.map((line, i) => i === 0 ? line : baseIndent + line).join('\n');
}

// What the snippet menu would offer at viewport point (x, y), or null when
// nothing applies there. Both right-click handlers use it, so the browser's
// own menu is only suppressed where a snippet menu replaces it. `known` are
// the environment's variable names; outside comments they're offered too.
function snippetMenuAt(view, x, y, known) {
    const pos = view.posAtCoords({ x, y });
    if (pos === null) {
        return null;
    }
    const { doc } = view.state;
    const text = doc.toString();
    const structure = structureOf(doc);
    const kind = contextKind(structure, text, pos);
    const categories = snippetsForContext(kind);
    const variables = isCommentAt(structure, doc, pos) ? [] : variableNames(text, known);
    if (!categories.length && !variables.length) {
        return null;
    }
    return { doc, pos, kind, categories, variables, line: doc.lineAt(pos) };
}

// At most one menu is open per page, across all editors.
let closeOpenSnippetMenu = null;

/* eslint-disable i18next/no-literal-string -- DOM construction: class names, attributes and selectors, not UI copy */

// Builds and shows the menu for `target` (from snippetMenuAt) at (x, y), and
// returns a function that removes it. `t` translates the menu labels.
function openSnippetMenu(view, target, x, y, t) {
    closeOpenSnippetMenu?.();
    const { doc, pos, kind, categories, variables, line } = target;
    // The current line's leading whitespace sets the base indent for
    // multi-line snippets.
    const baseIndent = /^[ \t]*/.exec(line.text)[0];

    const backdrop = document.createElement('div');
    backdrop.className = 'snippet-menu-backdrop';
    const menu = document.createElement('div');
    menu.className = 'snippet-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', t('caddyfile.insertSnippet'));

    let closed = false;
    function close() {
        if (closed) {
            return;
        }
        closed = true;
        backdrop.remove();
        if (closeOpenSnippetMenu === close) {
            closeOpenSnippetMenu = null;
        }
    }

    // mousedown, not pointerdown: a pointerdown on a menu item would
    // dismiss before its click fires. Only the backdrop itself dismisses.
    backdrop.addEventListener('mousedown', (e) => {
        if (e.target === backdrop) {
            close();
        }
    });
    // Keep focus where it is while clicking an item. Safari doesn't focus
    // buttons on click, so the focused item would otherwise blur, and the
    // focusout below would close the menu before the click lands.
    menu.addEventListener('mousedown', (e) => {
        e.preventDefault();
    });
    // Focus leaving the menu (Tab, Shift+Tab, switching windows) closes it.
    menu.addEventListener('focusout', (e) => {
        if (!menu.contains(e.relatedTarget)) {
            close();
        }
    });

    function addSection(title, entries) {
        const heading = document.createElement('div');
        heading.className = 'snippet-menu-heading';
        heading.textContent = title;
        menu.appendChild(heading);

        for (const { label, text, insertAt } of entries) {
            const item = document.createElement('button');
            item.className = 'snippet-menu-item';
            item.setAttribute('role', 'menuitem');
            item.textContent = label;
            item.addEventListener('click', () => {
                // The offsets below belong to the document the menu opened
                // on. Any edit closes the menu, so this is only a backstop.
                if (closed || view.destroyed || view.state.doc !== doc) {
                    close();
                    return;
                }
                close();
                view.dispatch({ changes: { from: insertAt, insert: text }, selection: { anchor: insertAt + text.length }, userEvent: 'input.type', scrollIntoView: true });
                view.focus();
            });
            menu.appendChild(item);
        }
    }

    for (const category of categories) {
        addSection(t(`caddyfile.snippetCategory.${category.key}`), category.snippets.map(snippet => ({
            label: t(`caddyfile.snippet.${snippet.key}`),
            text: indentSnippet(snippetText(snippet), baseIndent),
            // Insert at the beginning of the line for top-level blocks,
            // or at the cursor position for directives/subdirectives.
            insertAt: kind === 'none' ? line.from : pos,
        })));
    }
    if (variables.length) {
        addSection(t('caddyfile.variables'), variables.map(name => ({ label: `{$${name}}`, text: `{$${name}}`, insertAt: pos })));
    }

    // Position relative to the viewport, clamped to stay visible.
    const pad = 8;
    const menuWidth = 220;
    const left = Math.min(x, window.innerWidth - menuWidth - pad);
    menu.style.left = `${Math.max(pad, left)}px`;
    menu.style.top = `${Math.max(pad, y)}px`;

    backdrop.appendChild(menu);
    document.body.appendChild(backdrop);
    closeOpenSnippetMenu = close;

    const rect = menu.getBoundingClientRect();
    if (rect.bottom > window.innerHeight - pad) {
        menu.style.top = `${Math.max(pad, window.innerHeight - rect.height - pad)}px`;
    }

    const items = [...menu.querySelectorAll('.snippet-menu-item')];
    let focused = 0;
    menu.addEventListener('focusin', (e) => {
        const index = items.indexOf(e.target);
        if (index >= 0) {
            focused = index;
        }
    });
    menu.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            close();
            view.focus();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            items[(focused + 1) % items.length]?.focus();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            items[(focused - 1 + items.length) % items.length]?.focus();
        }
    });
    items[0]?.focus();
    return close;
}

/* eslint-enable i18next/no-literal-string */

// Extension: right-click shows the snippet menu in place of the browser's own,
// wherever snippets apply. Elsewhere the native menu is left alone. Safari
// shows its native menu on mousedown (button 2), so that is suppressed too.
// The menu belongs to its editor: an edit or destroying the view closes it, so
// a stale insertion offset can never be applied. `tRef` holds the current
// translator, so language changes take effect immediately, and `variablesRef`
// the environment's variable names.
function snippetContextMenu(tRef, variablesRef) {
    return ViewPlugin.fromClass(class {
        constructor() {
            this.close = null;
        }

        update(update) {
            if (update.docChanged) {
                this.dismiss();
            }
        }

        destroy() {
            this.dismiss();
        }

        dismiss() {
            this.close?.();
            this.close = null;
        }
    }, {
        eventHandlers: {
            mousedown(event, view) {
                if (event.button === 2 && snippetMenuAt(view, event.clientX, event.clientY, variablesRef.current)) {
                    event.preventDefault();
                }
                return false;
            },
            contextmenu(event, view) {
                const target = snippetMenuAt(view, event.clientX, event.clientY, variablesRef.current);
                if (!target) {
                    return false;
                }
                event.preventDefault();
                this.dismiss();
                this.close = openSnippetMenu(view, target, event.clientX, event.clientY, tRef.current);
                return true;
            },
        },
    });
}

// Creates an editor for `doc` in `parent`. `onChange` receives the full text
// after each edit, and `t` translates the editor's own labels. Nothing here
// rewrites the document on load, and folding never changes it: content only
// changes through the user's own edits. With `vimMode`, vim keybindings and a
// mode status bar are added, and its save and quit commands call `onSave`,
// `onQuit` and `isModified` (see defineVimCommands). `view.setVimMode` switches
// vim later without rebuilding the editor, so undo history survives.
export function createCaddyfileEditor({ parent, doc, dark, padding, onChange, t, vimMode = false, onSave, onQuit, isModified }) {
    const phrasesCompartment = new Compartment();
    const vimCompartment = new Compartment();
    const tRef = { current: t };
    const variablesRef = { current: [] };
    const state = EditorState.create({
        doc,
        extensions: [
            // Before the other keymaps, so vim sees keys first
            vimCompartment.of([]),
            phrasesCompartment.of(EditorState.phrases.of(editorPhrases(t))),
            lineNumbers(), caddyfileFolding, foldGutter(), codeFolding(), highlightActiveLineGutter(), highlightSpecialChars(),
            history(), drawSelection(), indentOnInput(), bracketMatching(),
            EditorState.languageData.of(() => [{ closeBrackets: { brackets: BRACKETS } }]),
            literalBrackets, closeBrackets(),
            autocompletion({ override: [variableCompletionSource(() => variablesRef.current), caddyfileCompletionSource], activateOnTyping: true }), editorSnippetKeymap,
            syntaxHighlighting(classHighlighter),
            StreamLanguage.define(caddyfile), editorTheme({ dark, padding }),
            indentation,
            snippetContextMenu(tRef, variablesRef),
            keymap.of([...bracketKeymap, ...editorIndentationKeymap, ...foldKeymap, ...defaultKeymap, ...historyKeymap]),
            EditorView.updateListener.of(update => {
                if (update.docChanged) {
                    onChange(update.state.doc.toString());
                }
            }),
            EditorView.lineWrapping,
        ],
    });
    const view = new EditorView({ state, parent });
    view.updatePhrases = (newT) => {
        tRef.current = newT;
        view.dispatch({ effects: phrasesCompartment.reconfigure(EditorState.phrases.of(editorPhrases(newT))) });
    };
    // Names of the environment variables {$VAR} can reference, once loaded.
    view.setVariables = (names) => {
        variablesRef.current = names;
    };
    // Vim loads on first use. Ignore stale requests and views closed meanwhile.
    let vimRequest = 0;
    view.setVimMode = async (enabled) => {
        const request = ++vimRequest;
        const vim = enabled ? await loadVim() : null;
        if (request === vimRequest && !view.destroyed) {
            view.dispatch({ effects: vimCompartment.reconfigure(vim ? [vim({ status: true }), vimLanguageData] : []) });
        }
    };
    vimHandlers.set(view, { onSave, onQuit, isModified });
    if (vimMode) {
        view.setVimMode(true);
    }
    return view;
}
