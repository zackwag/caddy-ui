import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import en from '../../src/frontend/src/i18n/locales/en.js';
import { until } from '../dev-caddy/harness.mjs';
import { apiSignIn, useBrowserFixture } from './fixture.mjs';

// CodeMirror's tab focus mode toggle from the default keymap.
const TOGGLE_TAB_FOCUS = process.platform === 'darwin' ? 'Shift+Alt+m' : 'Control+m';
// Tab-indented on purpose: editing must keep existing tabs rather than convert them.
const SITE = 'site.test {\n\treverse_proxy app:3000\n    respond ok\n}';

// CodeMirror ignores Shift when matching a printed character, so Ctrl+Shift+z
// with a lowercase z reaches its Ctrl-z undo binding on Linux. Mod-y is redo
// everywhere except macOS, where Cmd+Shift+Z is.
const REDO = process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y';

// CodeMirror's fold keys from its fold keymap.
const FOLD = process.platform === 'darwin' ? 'Meta+Alt+BracketLeft' : 'Control+Shift+BracketLeft';
const UNFOLD = process.platform === 'darwin' ? 'Meta+Alt+BracketRight' : 'Control+Shift+BracketRight';
const UNFOLD_ALL = 'Control+Alt+BracketRight';
const NESTED = 'site.test {\n\thandle /api/* {\n\t\treverse_proxy app:3000\n\t}\n\trespond "{ not a block"\n}';

const visibleText = root => root.locator('.cm-line').evaluateAll(lines => lines.map(line => line.textContent).join('\n'));

// Folding checks shared by both editors (#428). Folded lines aren't rendered,
// so the full text is compared after unfolding.
async function exerciseFolding(page, root, label) {
    const content = root.locator('.cm-content');
    // CodeMirror sizes each gutter with a hidden copy of a marker, so only visible ones count
    const foldMarkers = root.locator(`.cm-foldGutter [title="${en.caddyfile.foldBlock}"]`).filter({ visible: true });
    const unfoldMarkers = root.locator(`.cm-foldGutter [title="${en.caddyfile.unfoldBlock}"]`).filter({ visible: true });
    const placeholders = root.locator('.cm-foldPlaceholder');
    async function caretOn(line) {
        await page.keyboard.press('ControlOrMeta+Home');
        for (let i = 1; i < line; i++) {
            await page.keyboard.press('ArrowDown');
        }
    }

    await content.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(NESTED);
    assert.equal(await foldMarkers.count(), 2, `${label}: the site and handle blocks fold, a brace in a quoted token doesn't`);

    // Nested blocks fold independently through the gutter
    await foldMarkers.nth(1).click();
    assert.equal(await placeholders.count(), 1, label);
    assert.equal(await placeholders.first().getAttribute('aria-label'), en.caddyfile.foldedBlock, label);
    assert.equal(await visibleText(root), 'site.test {\n\thandle /api/* {…}\n\trespond "{ not a block"\n}', `${label}: only the handle body is hidden`);
    await foldMarkers.first().click();
    assert.equal(await visibleText(root), 'site.test {…}', `${label}: the site block folds around it`);
    await unfoldMarkers.first().click();
    assert.equal(await visibleText(root), 'site.test {\n\thandle /api/* {…}\n\trespond "{ not a block"\n}', `${label}: the inner fold survives unfolding the outer one`);
    await unfoldMarkers.first().click();
    assert.equal(await visibleText(root), NESTED, `${label}: folding never changes the text`);

    // The keyboard commands fold and unfold the block at the caret. Gutter
    // clicks leave focus outside the text, so return to it first.
    await content.focus();
    await caretOn(2);
    await page.keyboard.press(FOLD);
    assert.equal(await placeholders.count(), 1, `${label}: the fold key folds the block at the caret`);
    await page.keyboard.press(UNFOLD);
    assert.equal(await visibleText(root), NESTED, `${label}: the unfold key unfolds it`);

    // Editing elsewhere while folded keeps both the fold and the text
    await caretOn(1);
    await page.keyboard.press(FOLD);
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('# after');
    assert.equal(await placeholders.count(), 1, `${label}: an edit outside the fold keeps it folded`);
    await page.keyboard.press(UNFOLD_ALL);
    assert.equal(await visibleText(root), NESTED + '\n# after', label);
    for (let i = 0; i < 10 && await visibleText(root) !== NESTED; i++) {
        await page.keyboard.press('ControlOrMeta+z');
    }
    assert.equal(await visibleText(root), NESTED, `${label}: undo after folding restores the text`);
    assert.equal(await foldMarkers.count(), 2, `${label}: undo keeps the fold markers`);
}

// Keyboard checks shared by both editors, through real key events only.
async function exerciseEditor(page, root, label) {
    const content = root.locator('.cm-content');
    const text = () => root.locator('.cm-line').evaluateAll(lines => lines.map(line => line.textContent).join('\n'));
    const focused = () => content.evaluate(element => element === document.activeElement);
    // From the start of the document, so ArrowDown keeps column 0
    async function caretAt(line, { end = false } = {}) {
        await page.keyboard.press('ControlOrMeta+Home');
        for (let i = 1; i < line; i++) {
            await page.keyboard.press('ArrowDown');
        }
        if (end) {
            await page.keyboard.press('End');
        }
    }
    async function undoAll() {
        const visited = [await text()];
        for (let i = 0; i < 20 && visited.at(-1) !== SITE; i++) {
            await page.keyboard.press('ControlOrMeta+z');
            visited.push(await text());
        }
        assert.equal(visited.at(-1), SITE, `${label}: undo restores the document, through ${JSON.stringify(visited)}`);
    }

    await content.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(SITE);
    assert.equal(await text(), SITE, label);

    // Enter keeps the line's own indentation, tab or spaces (#429)
    await caretAt(2, { end: true });
    await page.keyboard.press('Enter');
    await page.keyboard.type('a');
    await caretAt(4, { end: true });
    await page.keyboard.press('Enter');
    await page.keyboard.type('b');
    assert.equal(await text(), 'site.test {\n\treverse_proxy app:3000\n\ta\n    respond ok\n    b\n}', `${label}: Enter keeps indentation`);
    await undoAll();
    await page.keyboard.press(REDO);
    assert.equal(await text(), 'site.test {\n\treverse_proxy app:3000\n\ta\n    respond ok\n}', `${label}: redo reapplies the first edit`);
    await undoAll();

    // Enter over a selection replaces it and leaves the caret after the indentation
    await caretAt(2, { end: true });
    for (let i = 0; i < 'app:3000'.length; i++) {
        await page.keyboard.press('Shift+ArrowLeft');
    }
    await page.keyboard.press('Enter');
    await page.keyboard.type('c');
    const replaced = (await text()).split('\n');
    assert.equal(replaced[1].trimEnd(), '\treverse_proxy', label);
    assert.equal(replaced[2], '\tc', `${label}: the caret follows the kept indentation`);
    await undoAll();

    // Tab at a caret inserts a literal tab without rewriting existing spaces.
    await caretAt(3, { end: true });
    await page.keyboard.press('Tab');
    await page.keyboard.type('d');
    assert.equal((await text()).split('\n')[2], '    respond ok\td', `${label}: Tab inserts a literal tab`);
    assert(await focused(), `${label}: Tab keeps focus in the editor`);
    await undoAll();

    // Tab and Shift+Tab move selected lines by one level. The selection ends at
    // the start of the closing line, which stays where it is.
    await caretAt(2);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Tab');
    assert.equal(await text(), 'site.test {\n\t\treverse_proxy app:3000\n\t    respond ok\n}', `${label}: Tab indents the selected lines with tabs`);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await text(), SITE, `${label}: Shift+Tab outdents them again`);
    await caretAt(1);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await text(), SITE, `${label}: outdenting an unindented line changes nothing`);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await text(), SITE, `${label}: an indentation is undone in one step`);

    // Brackets complete, and Enter between braces opens an indented body with
    // the closing brace aligned to its opening line (#431)
    await caretAt(2, { end: true });
    await page.keyboard.press('Enter');
    await page.keyboard.type('handle {');
    assert.equal((await text()).split('\n')[2], '\thandle {}', `${label}: { gains its closing brace`);
    await page.keyboard.press('Enter');
    await page.keyboard.type('respond (a) [b]');
    assert.equal(await text(), 'site.test {\n\treverse_proxy app:3000\n\thandle {\n\t\trespond (a) [b]\n\t}\n    respond ok\n}',
        `${label}: Enter adds a tab inside the tab-indented block, and typed closing brackets step over their completions`);
    await page.keyboard.type(' (');
    await page.keyboard.press('Backspace');
    assert.equal((await text()).split('\n')[3], '\t\trespond (a) [b] ', `${label}: Backspace removes a completed pair`);
    await undoAll();

    // In comments and quoted text a bracket is just text
    await caretAt(3, { end: true });
    await page.keyboard.type(' # see {');
    assert.equal((await text()).split('\n')[2], '    respond ok # see {', `${label}: no completion in a comment`);
    await page.keyboard.press('Enter');
    await page.keyboard.type('respond "{');
    assert.equal((await text()).split('\n')[3], '    respond "{', `${label}: no completion in a quoted token`);
    await undoAll();

    // A pair can be completed as code and then become literal text. Its
    // original completion must not swallow a closer or delete a second char.
    for (const context of [
        { name: 'comment', prefix: '# ' },
        { name: 'quoted token', prefix: '"' },
        { name: 'backtick token', prefix: '`' },
        { name: 'heredoc', prefix: '<<EOF', newline: true },
    ]) {
        for (const [opening, closing] of [['(', ')'], ['[', ']'], ['{', '}']]) {
            const literalLine = `    respond ok ${context.prefix}${context.newline ? '\n    ' : ''}`;
            async function preparePair() {
                await caretAt(3, { end: true });
                await page.keyboard.type(' ' + opening);
                await page.keyboard.press('ArrowLeft');
                await page.keyboard.type(context.prefix);
                if (context.newline) {
                    await page.keyboard.press('Enter');
                }
                await page.keyboard.press('ArrowRight');
                assert.equal(await text(), SITE.replace('    respond ok', literalLine + opening + closing));
            }
            await preparePair();
            await page.keyboard.type(closing);
            assert.equal(await text(), SITE.replace('    respond ok', literalLine + opening + closing + closing),
                `${label}: typing ${closing} inserts text in a ${context.name}`);
            await undoAll();
            await preparePair();
            await page.keyboard.press('Backspace');
            assert.equal(await text(), SITE.replace('    respond ok', literalLine + closing),
                `${label}: Backspace removes only the preceding character in a ${context.name}`);
            await undoAll();
        }
    }

    // Pairs already present in literal text have the same single-character
    // Backspace behavior, without any completion metadata.
    await caretAt(3, { end: true });
    await page.keyboard.insertText(' "{}"');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Backspace');
    assert.equal((await text()).split('\n')[2], '    respond ok "}"', `${label}: Backspace preserves the other bracket of a loaded literal pair`);
    await undoAll();


    // Keyboard-only ways out: Escape then Tab, or the tab focus mode toggle
    await content.focus();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    assert(!await focused(), `${label}: Escape then Tab moves focus out of the editor`);
    assert.equal(await text(), SITE, label);
    await content.focus();
    await page.keyboard.press(TOGGLE_TAB_FOCUS);
    await page.keyboard.press('Tab');
    assert(!await focused(), `${label}: Tab moves focus while tab focus mode is on`);
    await content.focus();
    await page.keyboard.press(TOGGLE_TAB_FOCUS);
    await caretAt(1);
    await page.keyboard.press('Tab');
    assert(await focused(), `${label}: turning tab focus mode off makes Tab indent again`);
    assert.equal((await text()).split('\n')[0], '\tsite.test {', label);
    await undoAll();
}

test('the Caddyfile and route editors share indentation, bracket completion, folding and a way out', { timeout: 150000 }, async t => {
    const { stack, page, origin, waitForView } = await useBrowserFixture(t);
    const original = (await stack.api('/caddyfile')).data;

    // Opening the editor leaves the file exactly as loaded
    await page.goto(origin + '/caddyfile', { waitUntil: 'domcontentloaded' });
    await waitForView('.cm-editor');
    const editor = page.locator('.editor-wrap');
    assert.equal(await editor.locator('.cm-line').evaluateAll(lines => lines.map(line => line.textContent).join('\n')), original, 'The editor shows the file exactly as loaded');
    await editor.locator('.editor-hint--desktop').filter({ hasText: en.caddyfile.upToDate }).waitFor();
    // Folding the loaded file changes nothing to save
    await editor.locator(`.cm-foldGutter [title="${en.caddyfile.foldBlock}"]`).filter({ visible: true }).first().click();
    await editor.locator('.cm-foldPlaceholder').waitFor();
    assert.equal((await editor.locator('.editor-hint--desktop').innerText()).trim(), en.caddyfile.upToDate, 'Folding is not an edit');
    await editor.locator(`.cm-foldGutter [title="${en.caddyfile.unfoldBlock}"]`).filter({ visible: true }).first().click();
    await exerciseEditor(page, editor, 'Caddyfile editor');
    await exerciseFolding(page, editor, 'Caddyfile editor');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(original);
    await editor.locator('.editor-hint--desktop').filter({ hasText: en.caddyfile.upToDate }).waitFor();

    // A Caddyfile site block, which the route modal edits as text (admin API routes have no block)
    const withSite = `${original.trimEnd()}\n\neditor-keys.test {\n\treverse_proxy 127.0.0.1:9\n}\n`;
    const saved = await stack.api('/caddyfile?fmt=false&sort=false', { method: 'PUT', body: withSite, plain: true });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    await page.goto(origin + '/routes', { waitUntil: 'domcontentloaded' });
    await waitForView('tr:has-text("editor-keys.test")');
    await page.locator('tr').filter({ hasText: 'editor-keys.test' }).getByTitle(en.routes.editRoute).click();
    const modal = page.locator('.modal').filter({ hasText: en.routes.editRoute });
    await modal.locator('.cm-editor').waitFor();
    await exerciseEditor(page, modal, 'Route editor');
    await exerciseFolding(page, modal, 'Route editor');
    assert(await modal.isVisible(), 'Escape in the route editor does not close its modal');
    await modal.getByRole('button', { name: en.common.close, exact: true }).click();
    await modal.waitFor({ state: 'detached' });
    assert.equal((await stack.api('/caddyfile')).data, withSite, 'Nothing was saved');
});

test('route autocomplete uses the complete site block returned by the backend', { timeout: 90000 }, async t => {
    const { stack, page, origin, waitForView } = await useBrowserFixture(t);
    const original = (await stack.api('/caddyfile')).data;
    const withSite = `${original.trimEnd()}\n\nautocomplete.test {\n\t\n\treverse_proxy 127.0.0.1:9\n}\n`;
    const saved = await stack.api('/caddyfile?fmt=false&sort=false', { method: 'PUT', body: withSite, plain: true });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));

    await page.goto(origin + '/routes', { waitUntil: 'domcontentloaded' });
    await waitForView('tr:has-text("autocomplete.test")');
    await page.locator('tr').filter({ hasText: 'autocomplete.test' }).getByTitle(en.routes.editRoute).click();
    const modal = page.locator('.modal').filter({ hasText: en.routes.editRoute });
    await modal.locator('.cm-editor').waitFor();
    assert.match(await visibleText(modal), /^autocomplete\.test \{\n/);

    await modal.locator('.cm-content').focus();
    await page.keyboard.press('ControlOrMeta+Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('End');
    await page.keyboard.type('re');
    await modal.getByRole('option', { name: 'reverse_proxy', exact: true }).click();
    assert.equal((await visibleText(modal)).split('\n')[1], '\treverse_proxy', 'The completion inserts a directive in the site body');

    await modal.getByRole('button', { name: en.common.close, exact: true }).click();
    assert.equal((await stack.api('/caddyfile')).data, withSite, 'Completing a directive does not save the route');
});

test('explicit autocomplete only offers names at directive positions', { timeout: 90000 }, async t => {
    const { stack, page, origin, waitForView } = await useBrowserFixture(t);
    const original = (await stack.api('/caddyfile')).data;
    await page.goto(origin + '/caddyfile', { waitUntil: 'domcontentloaded' });
    await waitForView('.cm-editor');
    const editor = page.locator('.editor-wrap');
    await page.clock.install();

    async function completeAfter(line) {
        await editor.locator('.cm-content').focus();
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.insertText(`autocomplete.test {\n${line}\n}`);
        await page.keyboard.press('ControlOrMeta+Home');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('End');
        await page.keyboard.press('Control+Space');
        // Advance CodeMirror's completion timers before asserting absence.
        await page.clock.runFor(500);
    }

    for (const line of ['\t', '\tre']) {
        await completeAfter(line);
        assert.equal(await editor.getByRole('option', { name: 'reverse_proxy', exact: true }).count(), 1, 'Blank and partially typed directive names still complete');
        await page.keyboard.press('Escape');
    }
    for (const line of ['\tencode ', '\tencode gz', '\tencode gzip ', '\t@']) {
        await completeAfter(line);
        assert.equal(await editor.locator('.cm-tooltip-autocomplete').count(), 0, `No directive completions after ${JSON.stringify(line)}`);
    }
    assert.equal((await stack.api('/caddyfile')).data, original, 'Requesting completions does not save the Caddyfile');
});

test('snippet completions move between fields both ways, and yield Tab to vim\'s normal mode', { timeout: 90000 }, async t => {
    const { page, origin, waitForView } = await useBrowserFixture(t);
    await page.goto(origin + '/caddyfile', { waitUntil: 'domcontentloaded' });
    await waitForView('.cm-editor');
    const editor = page.locator('.editor-wrap');
    const content = editor.locator('.cm-content');
    const status = editor.locator('.cm-vim-panel');
    const focused = () => content.evaluate(element => element === document.activeElement);
    const secondLine = async () => (await visibleText(editor)).split('\n')[1];
    const acceptRedirSnippet = () => editor.getByRole('option', { name: /— redir$/ }).click();

    await content.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('snippet.test {\n\t\n}');
    await page.keyboard.press('ControlOrMeta+Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('End');
    await page.keyboard.type('redir');
    await acceptRedirSnippet();
    assert.equal(await secondLine(), '\tredir /old /new permanent');

    // Shift+Tab from the last field returns to the one before it (#535 review)
    await page.keyboard.type('/a');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.type('/b');
    assert.equal(await secondLine(), '\tredir /a /b permanent', 'Shift+Tab from the last field selects the previous one');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.type('X');
    assert.equal(await secondLine(), '\tredir /a /b permanentX', 'Tab past the last field leaves the caret after the snippet');

    // In vim's normal mode Tab leaves the editor even while a snippet is active
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('snippet.test {\n\t\n}');
    await editor.getByLabel(en.caddyfile.vimMode).check();
    await status.filter({ hasText: '--NORMAL--' }).waitFor();
    await content.focus();
    await page.keyboard.press('Escape');
    await page.keyboard.type('ggjA');
    await page.keyboard.type('redir');
    await acceptRedirSnippet();
    await page.keyboard.press('Escape');
    await status.filter({ hasText: '--NORMAL--' }).waitFor();
    await page.keyboard.press('Tab');
    assert(!await focused(), 'Tab in normal mode moves focus out of the editor');
    assert.equal(await secondLine(), '\tredir /old /new permanent', 'Tab in normal mode changes nothing');
    assert.equal(await status.filter({ hasText: '--VISUAL--' }).count(), 0, 'Tab in normal mode does not select the next field');
});

test('vim mode is a server preference, and :w saves from both editors', { timeout: 90000 }, async t => {
    const { stack, page, context, origin, waitForView } = await useBrowserFixture(t);
    const original = (await stack.api('/caddyfile')).data;
    const withSite = `${original.trimEnd()}\n\neditor-vim.test {\n\treverse_proxy 127.0.0.1:9\n}\n`;
    const seeded = await stack.api('/caddyfile?fmt=false&sort=false', { method: 'PUT', body: withSite, plain: true });
    assert.equal(seeded.status, 200, JSON.stringify(seeded.data));
    const text = root => root.locator('.cm-line').evaluateAll(lines => lines.map(line => line.textContent).join('\n'));

    // A stale browser preference cannot override the server's default.
    await page.evaluate(() => localStorage.setItem('caddy_ui_editor_vim', 'true'));
    await page.goto(origin + '/caddyfile', { waitUntil: 'domcontentloaded' });
    await waitForView('.cm-editor');
    const editor = page.locator('.editor-wrap');
    assert.equal(await editor.locator('.cm-vim-panel').count(), 0, 'Vim mode is off by default');
    const toggle = editor.getByLabel(en.caddyfile.vimMode);
    assert(!await toggle.isChecked());

    // Keep the saved text exactly as typed
    await editor.getByLabel('caddy fmt').uncheck();
    await editor.getByLabel(en.caddyfile.sortEntries).uncheck();
    const saved = page.waitForResponse(response => response.url() === origin + '/api/settings' && response.request().method() === 'PUT');
    await toggle.check();
    assert.equal((await saved).status(), 200);
    const status = editor.locator('.cm-vim-panel');
    await status.filter({ hasText: '--NORMAL--' }).waitFor();
    assert.equal((await stack.api('/settings')).data.editorVim, true, 'The preference is available through the settings API');
    const settingsFile = join(stack.directory, 'backend', 'settings.json');
    assert.equal(JSON.parse(await readFile(settingsFile, 'utf8')).editorVim, true, 'The preference is persisted on disk');

    // Normal mode keys move rather than insert; O opens a line in insert mode
    await editor.locator('.cm-content').click();
    await page.keyboard.press('Escape');
    await page.keyboard.type('ggjk');
    assert.equal(await text(editor), withSite, 'Normal mode keys do not insert text');
    await page.keyboard.type('O');
    await status.filter({ hasText: '--INSERT--' }).waitFor();
    await page.keyboard.type('# edited in vim');
    await page.keyboard.press('Escape');
    await status.filter({ hasText: '--NORMAL--' }).waitFor();
    const edited = `# edited in vim\n${withSite}`;
    assert.equal(await text(editor), edited);

    // :w saves through the normal save flow
    await page.keyboard.type(':w');
    await page.keyboard.press('Enter');
    await editor.locator('.editor-hint--desktop').filter({ hasText: en.caddyfile.upToDate }).waitFor();
    assert.equal((await stack.api('/caddyfile')).data, edited, ':w saved the Caddyfile');

    // The preference survives a reload and applies to the route editor
    await page.goto(origin + '/routes', { waitUntil: 'domcontentloaded' });
    await waitForView('tr:has-text("editor-vim.test")');
    await page.locator('tr').filter({ hasText: 'editor-vim.test' }).getByTitle(en.routes.editRoute).click();
    const modal = page.locator('.modal').filter({ hasText: en.routes.editRoute });
    await modal.locator('.cm-vim-panel').filter({ hasText: '--NORMAL--' }).waitFor();
    await modal.locator('.cm-content').click();
    await page.keyboard.press('Escape');
    await page.keyboard.type('ggj$a0');
    await page.keyboard.press('Escape');
    assert.equal((await text(modal)).split('\n')[1], '\treverse_proxy 127.0.0.1:90', 'Vim edits the site block');
    await page.keyboard.type(':w');
    await page.keyboard.press('Enter');
    await modal.waitFor({ state: 'detached' });
    assert.match((await stack.api('/caddyfile')).data, /reverse_proxy 127\.0\.0\.1:90\n/, ':w saved the route');

    // A separate browser session loads the server setting without local state.
    const otherContext = await context.browser().newContext();
    try {
        await apiSignIn(otherContext, origin, stack.credentials);
        const otherPage = await otherContext.newPage();
        otherPage.setDefaultTimeout(10000);
        await otherPage.goto(origin + '/caddyfile', { waitUntil: 'domcontentloaded' });
        await otherPage.locator('.cm-vim-panel').filter({ hasText: '--NORMAL--' }).waitFor();
        assert.equal(await otherPage.evaluate(() => localStorage.getItem('caddy_ui_editor_vim')), null);
        const disabled = otherPage.waitForResponse(response => response.url() === origin + '/api/settings' && response.request().method() === 'PUT');
        await otherPage.getByLabel(en.caddyfile.vimMode).uncheck();
        assert.equal((await disabled).status(), 200);
        assert.equal((await stack.api('/settings')).data.editorVim, false);
        assert.equal(JSON.parse(await readFile(settingsFile, 'utf8')).editorVim, false);
    } finally {
        await otherContext.close();
    }
    await page.goto(origin + '/caddyfile', { waitUntil: 'domcontentloaded' });
    await waitForView('.cm-editor');
    assert(!await toggle.isChecked(), 'Reloading picks up the change from the other session');
    assert.equal(await editor.locator('.cm-vim-panel').count(), 0);
});

test('vim mode keeps undo history when toggled, and follows the editors\' indentation, comment, Tab and quit rules', { timeout: 120000 }, async t => {
    const { stack, page, origin, waitForView } = await useBrowserFixture(t);
    const original = (await stack.api('/caddyfile')).data;
    await page.goto(origin + '/caddyfile', { waitUntil: 'domcontentloaded' });
    await waitForView('.cm-editor');
    const editor = page.locator('.editor-wrap');
    const content = editor.locator('.cm-content');
    const status = editor.locator('.cm-vim-panel');
    const toggle = editor.getByLabel(en.caddyfile.vimMode);
    const focused = () => content.evaluate(element => element === document.activeElement);
    const lines = async () => (await visibleText(editor)).split('\n');
    // Vim's undo, one step at a time, back to `expected`
    async function undoTo(expected, label) {
        const visited = [await visibleText(editor)];
        for (let i = 0; i < 5 && visited.at(-1) !== expected; i++) {
            await page.keyboard.type('u');
            visited.push(await visibleText(editor));
        }
        assert.equal(visited.at(-1), expected, `${label}: u restores the document, through ${JSON.stringify(visited)}`);
    }

    await content.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(SITE);

    // An edit made before vim is turned on can be undone with vim, and a vim
    // edit after it's turned off with the plain editor (#461 review)
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type('X');
    await toggle.check();
    await status.filter({ hasText: '--NORMAL--' }).waitFor();
    await content.focus();
    await page.keyboard.press('Escape');
    await page.keyboard.type('u');
    assert.equal(await visibleText(editor), SITE, 'u undoes the edit made before vim was on');
    await page.keyboard.press('Control+r');
    assert.equal(await visibleText(editor), `${SITE}X`, '<C-r> redoes it');
    await page.keyboard.type('ggx');
    const vimEdited = `${SITE.slice(1)}X`;
    assert.equal(await visibleText(editor), vimEdited);
    await toggle.uncheck();
    await status.waitFor({ state: 'detached' });
    assert.equal(await visibleText(editor), vimEdited, 'Turning vim off keeps the text');
    await content.focus();
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await visibleText(editor), `${SITE}X`, 'The plain editor undoes the vim edit');
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await visibleText(editor), SITE);
    await toggle.check();
    await status.filter({ hasText: '--NORMAL--' }).waitFor();
    await content.focus();
    await page.keyboard.press('Escape');

    // o and O open a line the way Enter does: a new block is indented, and
    // existing indentation is kept as it is, spaces included
    await page.keyboard.type('ggoZ');
    await page.keyboard.press('Escape');
    assert.equal((await lines())[1], '\tZ', 'o indents inside a new block');
    await undoTo(SITE, 'o');
    await page.keyboard.type('ggjjoZ');
    await page.keyboard.press('Escape');
    assert.equal((await lines())[3], '    Z', 'o keeps space indentation');
    await undoTo(SITE, 'o');

    // gc comments with # after the indentation, and toggles back
    await page.keyboard.type('ggjgcc');
    assert.equal((await lines())[1], '\t# reverse_proxy app:3000', 'gcc comments the line');
    await page.keyboard.type('gcc');
    assert.equal(await visibleText(editor), SITE, 'gcc again uncomments it');

    // Tab indents in insert mode, but in normal mode it moves focus without editing
    await page.keyboard.type('ggjA');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    assert.equal((await lines())[1], '\treverse_proxy app:3000\t', 'Tab indents in insert mode');
    assert(await focused(), 'Tab in insert mode keeps focus');
    await undoTo(SITE, 'Insert-mode Tab');
    await page.keyboard.press('Tab');
    assert(!await focused(), 'Tab in normal mode moves focus out of the editor');
    assert.equal(await visibleText(editor), SITE, 'Tab in normal mode changes nothing');
    await content.focus();
    await page.keyboard.press('Escape');

    // There's nothing to close here: :q isn't a command, and :x saves
    await page.keyboard.type(':q');
    await page.keyboard.press('Enter');
    await status.filter({ hasText: 'Not an editor command ":q"' }).waitFor();
    await editor.getByLabel('caddy fmt').uncheck();
    await editor.getByLabel(en.caddyfile.sortEntries).uncheck();
    await toggle.uncheck();
    await content.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(original);
    await toggle.check();
    await status.filter({ hasText: '--NORMAL--' }).waitFor();
    await content.focus();
    await page.keyboard.press('Escape');
    await page.keyboard.type('Gi# saved with :x');
    await page.keyboard.press('Escape');
    await page.keyboard.type(':x');
    await page.keyboard.press('Enter');
    await editor.locator('.editor-hint--desktop').filter({ hasText: en.caddyfile.upToDate }).waitFor();
    assert.equal((await stack.api('/caddyfile')).data, `${original}# saved with :x`, ':x saved the Caddyfile');

    // The route editor can be closed: :q refuses to discard changes, :q! does,
    // :x without changes only closes, and :x and :wq save and close
    const withSite = `${original.trimEnd()}\n\neditor-vim-quit.test {\n\treverse_proxy 127.0.0.1:9\n}\n`;
    const seeded = await stack.api('/caddyfile?fmt=false&sort=false', { method: 'PUT', body: withSite, plain: true });
    assert.equal(seeded.status, 200, JSON.stringify(seeded.data));
    await page.goto(origin + '/routes', { waitUntil: 'domcontentloaded' });
    await waitForView('tr:has-text("editor-vim-quit.test")');
    const modal = page.locator('.modal').filter({ hasText: en.routes.editRoute });
    async function openRoute() {
        await page.locator('tr').filter({ hasText: 'editor-vim-quit.test' }).getByTitle(en.routes.editRoute).click();
        await modal.locator('.cm-vim-panel').filter({ hasText: '--NORMAL--' }).waitFor();
        await modal.locator('.cm-content').click();
        await page.keyboard.press('Escape');
    }
    async function ex(command) {
        await page.keyboard.type(`:${command}`);
        await page.keyboard.press('Enter');
    }
    async function editPort(digit) {
        await page.keyboard.type(`ggj$a${digit}`);
        await page.keyboard.press('Escape');
    }

    await openRoute();
    await ex('q');
    await modal.waitFor({ state: 'detached' });
    await openRoute();
    await editPort('0');
    await ex('q');
    await modal.locator('.cm-vim-panel').filter({ hasText: 'E37: No write since last change' }).waitFor();
    assert(await modal.isVisible(), ':q with changes leaves the modal open');
    await ex('q!');
    await modal.waitFor({ state: 'detached' });
    assert.equal((await stack.api('/caddyfile')).data, withSite, ':q! discarded the change');
    await openRoute();
    await ex('x');
    await modal.waitFor({ state: 'detached' });
    assert.equal((await stack.api('/caddyfile')).data, withSite, ':x without changes saves nothing');
    await openRoute();
    await editPort('0');
    await ex('x');
    await modal.waitFor({ state: 'detached' });
    assert.match((await stack.api('/caddyfile')).data, /reverse_proxy 127\.0\.0\.1:90\n/, ':x saved the route');
    await waitForView('tr:has-text("editor-vim-quit.test")');
    await openRoute();
    await editPort('1');
    await ex('wq');
    await modal.waitFor({ state: 'detached' });
    assert.match((await stack.api('/caddyfile')).data, /reverse_proxy 127\.0\.0\.1:901\n/, ':wq saved the route');
});

test('the snippet menu replaces the native menu only where snippets or variables apply, and closes with its editor state', { timeout: 90000 }, async t => {
    const { stack, page, waitForView } = await useBrowserFixture(t);
    const original = (await stack.api('/caddyfile')).data;
    // Navigated to inside the app, so going back unmounts the editor
    await page.locator('.nav-item').filter({ hasText: en.sidebar.nav.caddyfile }).click();
    await waitForView('.cm-editor');
    assert.equal(new URL(page.url()).pathname, '/caddyfile');
    const editor = page.locator('.editor-wrap');
    const content = editor.locator('.cm-content');
    const line = index => editor.locator('.cm-line').nth(index);
    const menu = page.getByRole('menu', { name: en.caddyfile.insertSnippet });
    const focused = () => content.evaluate(element => element === document.activeElement);

    // Whether each right-button event had its default (the native menu) prevented
    await page.evaluate(() => {
        window.rightClicks = [];
        for (const type of ['mousedown', 'contextmenu']) {
            window.addEventListener(type, event => {
                if (event.button === 2) {
                    window.rightClicks.push(`${type}:${event.defaultPrevented ? 'prevented' : 'native'}`);
                }
            });
        }
    });
    async function rightClick(locator) {
        await page.evaluate(() => { window.rightClicks = []; });
        await locator.click({ button: 'right' });
        return page.evaluate(() => window.rightClicks);
    }

    await content.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('snippets.test {\n\treverse_proxy app:3000 {\n\t\thealth_uri /health\n\t\t# note\n\t}\n\t\n\trespond {$GREETING}\n}');

    // Neither snippets nor variables apply in a comment inside reverse_proxy, so neither the mousedown that Safari opens
    // its menu on nor contextmenu is consumed
    assert.deepEqual(await rightClick(line(3)), ['mousedown:native', 'contextmenu:native'], 'The native menu stays in comments without snippets');
    assert.equal(await menu.count(), 0);

    // No snippets apply inside reverse_proxy, but variables do, including the
    // ones the file references. One is inserted where the menu opened.
    assert.deepEqual(await rightClick(line(2)), ['mousedown:prevented', 'contextmenu:prevented'], 'The variables menu replaces the native menu');
    assert.equal(await menu.getByText(en.caddyfile.snippetCategory.directives).count(), 0, 'No snippets inside reverse_proxy');
    await menu.getByText(en.caddyfile.variables, { exact: true }).waitFor();
    // From the instance's environment, not the file
    await menu.getByRole('menuitem', { name: '{$PATH}', exact: true }).waitFor();
    await menu.getByRole('menuitem', { name: '{$GREETING}', exact: true }).click();
    await menu.waitFor({ state: 'detached' });
    assert.equal(await line(2).textContent(), '\t\thealth_uri /health{$GREETING}');
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await line(2).textContent(), '\t\thealth_uri /health');

    // Directive snippets apply in the site body, and replace the native menu
    assert.deepEqual(await rightClick(line(5)), ['mousedown:prevented', 'contextmenu:prevented'], 'The snippet menu replaces the native menu');
    await menu.waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });
    assert(await focused(), 'Escape returns focus to the editor');

    // Choosing a snippet inserts it with the line's indentation
    await rightClick(line(5));
    await menu.getByRole('menuitem', { name: en.caddyfile.snippet.reverseProxy, exact: true }).click();
    await menu.waitFor({ state: 'detached' });
    assert.equal(await line(5).textContent(), '\treverse_proxy localhost:8080');
    assert(await focused(), 'Inserting returns focus to the editor');
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await line(5).textContent(), '\t');

    // Typing `{$` completes a variable inside the auto-closed brace
    await line(5).click();
    await page.keyboard.press('End');
    await page.keyboard.type('respond {$GR');
    // Clicked rather than Enter: CodeMirror ignores Enter for 75ms after the list changes
    await page.locator('.cm-tooltip-autocomplete li').filter({ hasText: /^\$GREETING$/ }).click();
    await page.keyboard.type(' ok');
    assert.equal(await line(5).textContent(), '\trespond {$GREETING} ok', 'The caret lands after the closing brace');

    // Focus leaving the menu closes it, so an edit afterwards can't leave a
    // stale insertion offset behind (the fixture fails on page errors)
    await rightClick(line(5));
    await menu.waitFor();
    await page.keyboard.press('Shift+Tab');
    await menu.waitFor({ state: 'detached' });
    await content.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    assert.equal(await visibleText(editor), '');

    // The menu goes with its editor
    await page.keyboard.insertText('snippets.test {\n\t\n}');
    await rightClick(line(1));
    await menu.waitFor();
    await page.goBack();
    await page.locator('.cm-editor').waitFor({ state: 'detached' });
    assert.equal(new URL(page.url()).pathname, '/dashboard');
    assert.equal(await page.locator('.snippet-menu-backdrop').count(), 0, 'Destroying the editor removes its menu');
    assert.equal((await stack.api('/caddyfile')).data, original, 'Nothing was saved');
});

test('an instance env file set on the Instances page adds its names to the editor\'s variables', { timeout: 90000 }, async t => {
    const { stack, page, waitForView } = await useBrowserFixture(t);
    await page.locator('.nav-item').filter({ hasText: en.sidebar.nav.instances }).click();
    await page.getByRole('button', { name: en.instances.edit, exact: true }).first().click();
    const field = page.locator('.field').filter({ hasText: en.instances.envPath });
    await field.locator('input').fill('/etc/os-release');
    await page.getByRole('button', { name: en.common.save, exact: true }).click();
    await page.locator('.data-val').filter({ hasText: '/etc/os-release' }).waitFor();
    assert.equal((await stack.api('/instances')).data.find(instance => instance.id === 'default').envPath, '/etc/os-release');

    await page.locator('.nav-item').filter({ hasText: en.sidebar.nav.caddyfile }).click();
    await waitForView('.cm-editor');
    const editor = page.locator('.editor-wrap');
    await editor.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('env.test {\n\t\n}');
    const menu = page.getByRole('menu', { name: en.caddyfile.insertSnippet });
    // From the env file inside the Caddy container, next to the container's own environment
    const fromFile = menu.getByRole('menuitem', { name: '{$PRETTY_NAME}', exact: true });
    // An open menu keeps the names loaded before it opened, so reopen it until they have
    await until(async () => {
        await page.keyboard.press('Escape');
        await editor.locator('.cm-line').nth(1).click({ button: 'right' });
        await menu.waitFor();
        return fromFile.isVisible();
    }, Boolean, { message: 'The env file names never reached the snippet menu' });
    await menu.getByRole('menuitem', { name: '{$PATH}', exact: true }).waitFor();
    await page.keyboard.press('Escape');
});
