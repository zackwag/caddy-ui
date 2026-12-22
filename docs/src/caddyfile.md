# Caddyfile behavior

## Saved versions and attribution

Saving commits the resulting Caddyfile as a new history version. Editing text in
the editor alone does not create a version; a confirmed import does. Restoring a
version saves its exact content without formatting or sorting as a new version
attributed to the current account; it does not change the original author.
Save, restore and import have distinct action labels.

History shows the authenticated account or API-token identity, action and apply
outcome for each version. A selected version initially compares with its recorded
predecessor, when retained. Comparisons across several saves show metadata for
both selected versions; they do not assign every changed line to one actor.

The administrator has a persistent account ID, independent of its username.
Snapshots reference that ID, or a token's existing ID. Active names are resolved
when listing history, so renaming an account does not rewrite its snapshots.
A small `actors.json` registry retains the last recorded name for identities that
are no longer present. API tokens remain read-only; token attribution prepares
history for future write scopes without granting them any additional access.

The previous file is preserved before writing. If it differs from the latest
version, it becomes an **Unknown** baseline: a file edited outside the UI is not
attributed to the administrator who next saves it. Old snapshots also remain
Unknown. Background detection also preserves observed external changes without
waiting for a later save; see [external configuration history](#external-configuration-history).

Rejected changes that roll back do not create an attributed saved version.
Force saves kept on disk despite a failed reload are marked **Saved; Caddy
rejected the reload**. If preserving the previous file fails, the save stops
before changing the Caddyfile. If recording history fails after a save has
already succeeded, the API completes successfully with a warning that history
could not be recorded. The UI shows a warning and operation-specific bookkeeping,
including maintenance recovery state, still completes. The applied change may
therefore lack a history version; it is not reported as rejected or rolled back.

Malformed or unreadable versions are skipped with a log warning rather than
blocking other history or saves. If the identity registry cannot be read, current
identities can still resolve; unavailable historical names appear as Unknown.
Damaged files are not automatically deleted. History caches parsed metadata for
unchanged versions and keeps an in-memory identity registry with serialized writes.

Route, maintenance, logging and metrics edits transform the latest file inside
a per-instance queue, preventing concurrent local commands from dropping each
other's file changes. Editor saves and imports intentionally replace the full
file. Drift detection shares this queue; external file/API writers remain
independent.

Each instance retains up to 20 saved versions and, separately, up to 20 external
observations, so frequent external reloads can't evict saved versions.
New versions store content and metadata
together in atomic JSON files under `HISTORY_PATH`; older plain Caddyfile
snapshots remain readable. Downloading a Caddyfile version through the history
API returns plain file content. Include both `HISTORY_PATH` and `AUTH_PATH` in
persistent storage and backups. Losing or resetting authentication storage creates
a new account identity rather than assigning its history to a new account with
the same name.

Attribution identifies the credential used to submit a change. It is not proof
of which person used that credential, and local history is not tamper-proof.

## Changes made outside caddy/ui

The backend checks every instance once a minute, whether or not anyone has the
UI open, and logs configuration changes it can't explain. Manual Caddyfile
edits, automation and direct admin API calls are all detected:

- The Caddyfile is fingerprinted with a SHA-256 hash of its text.
- The running config is fingerprinted with the `ETag` Caddy sends for
  `GET /config/` (Caddy 2.6 and later), or with a hash of the response when
  there isn't one.

caddy/ui keeps the state it expects separate from the state it observes. The
expected state comes from the startup baseline and from caddy/ui's own changes
once they read back as verified (see
[configuration change verification](api.md#configuration-change-verification)).
A change that didn't verify, for example one that timed out, is accepted only
when a later check finds the file it wrote and a running config that matches
it. Anything else is reported as
`Configuration changed outside caddy-ui`, naming the instance and whether the
`file`, the running config (`live`) or both changed. Observing a change never
makes it the expected state, so it stays reported until the configuration
returns to the expected state or caddy/ui saves a new one.

A route add, edit or deletion updates only that route in the expected running
configuration, whether or not the operation also writes the Caddyfile. An
unrelated external edit remains unexplained. A full save or reload instead uses
the adapter's complete intended configuration. File expectations use the text
that was verified, rather than a later read that could include another edit.

To attribute route changes, the monitor retains the expected configuration and
the last observed file and JSON in memory. The expected state determines whether
a change is explained; the previous observation supplies the before side of a
history diff. Observations never become verified expectations merely because
they were recorded.

Each distinct unexplained state is logged once, so an edit that stays in
place doesn't repeat every minute. Failed checks are logged separately as
`Configuration drift check unavailable`, once per outage, and never count as
changes. Available representations can still be recorded while the other one
is unreadable. Logs contain short fingerprints, never configuration text.

### External configuration history

The Caddyfile editor's History panel includes **External observation** entries
attributed to **Unknown**. Each contains the previous and current observed
Caddyfile text, the live configuration, or both, with the instance and
detection time.

Live JSON contains values Caddy resolved at adapt time, such as DNS provider
tokens, where the Caddyfile keeps `{$VAR}` placeholders. By default, a live
change therefore records only a fingerprint of each side and the changed
[JSON Pointer](https://datatracker.ietf.org/doc/html/rfc6901) paths, with no
values. Set `CADDY_UI_HISTORY_LIVE_JSON=true` to keep the complete before/after
JSON instead. JSON object keys are then ordered for readable diffs; array order
is preserved.
Detection time is not a known modification time. Changes made by an untracked
process or directly through Caddy's admin API cannot be assigned to a person.

Combined entries show both representations without claiming they have the same
author or that the live JSON came from a successful reload of that file.
Subsequent changes compare with the preceding observation, including returns to
the expected state. A missing previous observation is labelled explicitly and
the current content is shown without inventing an empty baseline.

Checks also run before queued UI/API configuration writes. Polling and
save-time discovery share their last observation, so the same detected
transition is recorded once. Verified local changes update the tracked state
without creating an external entry. Existing attribution for editor, route and
other file-backed UI changes remains unchanged; API tokens still cannot write.

External observations have their own 20-entry retention limit and share the
management-access restrictions of saved versions. Their before/after content is
kept in atomic files with mode `0600`; newly created history directories use
`0700`. Configuration content is excluded from list metadata, logs and
notifications. Keep `HISTORY_PATH` on protected persistent storage: Caddyfile
text can contain credentials, and so can live JSON when
`CADDY_UI_HISTORY_LIVE_JSON=true`. This is local investigation history, not a
tamper-proof audit log.

The panel offers Diff and Raw views. Entries that contain observed Caddyfile
text can restore that file through the existing save/reload flow, with an
explicit warning that this does not restore the recorded live JSON. JSON-only
observations cannot use Restore. Reading a JSON-only entry through the plain
Caddyfile endpoint is rejected; its before/after data is available through
`GET /api/caddyfile/history/:filename/changes`. Viewing or recording history
does not write to the file or live configuration. Caddy has no general inverse
conversion from JSON to Caddyfile, and reconciliation is a separate operation.

If recording an observed transition fails, the monitor logs a failure without
accepting it as a verified state or advancing its last observation. Later
checks retry. A local write stops if its pre-write check cannot preserve an
external transition. An unreadable representation retains its last successful
observation; recovery compares against that value. On backend startup, the
first observations establish a new baseline; changes during downtime and
intermediate states between polls cannot be reconstructed.

Limitations:

- Only the main Caddyfile is fingerprinted. An edit to an imported file shows
  up only once Caddy reloads it and the running config changes.
- A change that's reverted within a minute can go unnoticed.
- The expected state isn't persisted. Restarting the backend establishes a new
  baseline, so changes made while it was stopped aren't reported.
- An unexplained change doesn't prove unauthorized access. It may be
  legitimate maintenance or automation.

## Caddyfile Titles

When enabled, route titles are stored as `#` comments inside each site block in your Caddyfile instead of in `route-notes.json`. This keeps titles co-located with the routes they describe and follows caddy/ui's principle of using the Caddyfile as the source of truth.

```caddyfile
blog.example.com {
    # My Blog
    reverse_proxy 192.168.4.88:8250
}
```

The first `#` comment inside a site block is treated as the title. It appears in the Route Manager search results and in the edit modal's Title field.

**Auto-detection (default):** On startup, if `route-notes.json` has existing entries, Caddyfile titles are disabled so nothing changes. On a fresh install with no notes, it is enabled automatically.

**Manual override:** Set the `CADDYFILE_TITLES` environment variable to `true` or `false` to force the behavior. When switching from `route-notes.json` to Caddyfile titles, existing notes will appear as the default title in the edit modal — save the route to write the title into the Caddyfile.

## Environment Variables in Caddyfile

Caddy supports `{$VAR_NAME}` syntax in the Caddyfile. Set the vars in your Caddy container's environment and they will be substituted at reload time:

```caddyfile
{
    admin 0.0.0.0:2019
    email {$EMAIL}
}

blog.{$DOMAIN} {
    reverse_proxy 192.168.4.88:8250
}
```

## Editing keys

The Caddyfile editor and the route editor's site-block editor handle these keys the same way. New indentation levels use literal tabs, matching `caddy fmt`. Existing tabs and spaces are preserved, and opening either editor never changes the file: only your own edits do. Tab display width affects their appearance, not the characters stored in the Caddyfile.

| Key | Effect |
| --- | --- |
| Enter | Starts the new line with the same leading whitespace as the current one, tabs or spaces, character for character. After a block's opening `{`, it indents one level more. Between `{` and `}`, it opens the block: the caret goes on an indented line and `}` moves to its own line, aligned with the opening line. |
| `{`, `[`, `(` | Inserts the matching closing bracket after the caret. Typing that closing bracket next steps over it, and Backspace between an empty pair removes both. In comments, quoted text and heredocs, brackets are typed as text. |
| Tab | Inserts one tab at the caret. With text selected, adds one tab before every selected line. |
| Shift+Tab | Removes one level of indentation from the current or selected lines, leaving any remaining tabs or spaces as they are. |
| Ctrl+Shift+[ (Cmd+Alt+[ on macOS) | Folds the block at the caret. Ctrl+Shift+] (Cmd+Alt+]) unfolds it. Ctrl+Alt+[ and Ctrl+Alt+] fold and unfold every block. |

Global options, sites, snippets, named matchers and nested directive blocks can also be folded and unfolded with the arrows beside the line numbers. A block needs at least one line between its braces to fold, and an unfinished block doesn't fold until its closing brace is typed. Folding only changes what's shown: the file you save always has every line.

A selection that ends at the very start of a line doesn't include that line. Each indentation change is a single undo step.

The editors find blocks the way Caddy does: a block opens at a `{` that stands alone as a token and closes at a lone `}`. Placeholders such as `{host}`, environment references such as `{$SITE}`, escaped `\{` and braces inside comments, quoted text or heredocs don't count, and an unfinished block never stops you from typing. Whether a complete Caddyfile is valid is still decided by Caddy when you save.

Since Tab indents, it doesn't move focus out of the editor. To leave the editor with the keyboard, press Escape and then Tab (or Shift+Tab) within two seconds. To make Tab move focus until you switch back, press Ctrl+M (Shift+Alt+M on macOS).

### Autocomplete

Typing a directive name shows completions matching the current context: directives inside a site block, global options inside the global block, and subdirectives inside a directive block. Press Ctrl+Space to open the list manually.

Completions with a detail suffix (e.g. `log — logGlobal`) are **snippet templates**. Selecting one inserts a multi-line template with pre-filled arguments. Tab moves the cursor to the next placeholder field and Shift+Tab moves back. The plain keyword completion (no suffix) inserts only the directive name.

| Icon | Meaning |
| --- | --- |
| Key | Keyword completion — inserts the directive name only |
| `abc` | Snippet completion — inserts a template with tab-stop placeholders |

Typing `$` after `{`, or at the start of an argument, lists the environment variables Caddy can substitute: the Caddy container's environment in Docker mode, the instance's [env file](instances.md#env-file) if it has one, and any `{$VAR}` the file already references. Selecting one inserts `{$VAR}` and adds the closing brace if it's missing. Only variable names are sent to the browser, never their values. A `$` elsewhere in a token, such as a regular expression anchor, doesn't open the list.

### Snippet context menu

Right-clicking in the editor opens a menu of directive templates filtered by where the cursor is:

| Context | Snippets shown |
| --- | --- |
| Top level (outside any block) | Site block templates: reverse proxy, redirect, file server, static response |
| Inside a site block | Directive templates: reverse_proxy, redir, respond, header, encode, tls, log, handle, handle_path, basicauth, file_server |
| Inside the global options block | Global option templates: email, admin, log, servers |
| Inside a directive block | No snippets (subdirective patterns vary too much by parent directive) |

Outside comments, the menu also ends with a **Variables** section listing the same environment variables as autocomplete. Selecting one inserts `{$VAR}` at the click position.

Selecting an item inserts the template at the click position. Multi-line templates inherit the current line's indentation; `caddy fmt` normalizes the rest on save. The menu dismisses on click-away or Escape, and arrow keys navigate between items.

### Vim mode

The **vim mode** checkbox in the Caddyfile editor's toolbar turns on vim keybindings in both editors. It's off by default and is saved in the server's `settings.json`, alongside theme and language preferences. The setting applies across browsers and devices when they load the app. A status bar under the editor shows the current mode. Switching vim mode on or off keeps your text and its undo history.

Vim mode follows the editing rules above where they overlap:

| Key | Effect |
| --- | --- |
| `o`, `O` | Open a line the way Enter does: existing indentation is kept as it is, and a line opened inside a new block is indented one level. |
| `gc`, `gcc` | Comment or uncomment lines with `#`. |
| Tab | In insert mode, indents as above, and with a visual selection, indents the selected lines. In normal mode it moves focus out of the editor without changing anything. |

| Command | Caddyfile editor | Route editor |
| --- | --- | --- |
| `:w` | Saves | Saves and closes |
| `:wq` | Saves | Saves and closes |
| `:x` | Saves | Saves and closes if there are changes, otherwise just closes |
| `:q` | Not available | Closes if there are no changes |
| `:q!` | Not available | Closes and discards changes |

Vim mode uses [`@replit/codemirror-vim`](https://github.com/replit/codemirror-vim), and its other keys and commands work as that package provides.

## Caddyfile Syntax Highlighting

The editor's Caddyfile highlighting is a [CodeMirror 6](https://codemirror.net/) `StreamLanguage` mode generated from [**zackwag/caddyfile-codemirror**](https://github.com/zackwag/caddyfile-codemirror), a small companion repo that stays in sync — automatically, every day — with the Caddyfile keyword vocabulary (directives, global options, subdirectives, matcher names, and plugin vocabulary) from [**Sean Whalen**](https://github.com/seanthegeek)'s [**rouge-lexer-caddyfile**](https://github.com/seanthegeek/rouge-lexer-caddyfile), the [Rouge](http://rouge.jneen.net/) lexer Jekyll/GitHub Pages uses to highlight ` ```caddyfile ` code blocks. That gem is the actual research into Caddy's (and its most-downloaded plugins') documented syntax; the CodeMirror mode is a hand-written translation of its grammar into CodeMirror's token-stream API.

`src/frontend/scripts/fetch-caddyfile-mode.mjs` fetches the latest generated file at dev/build time (wired into `npm run dev` and `npm run build` via `predev`/`prebuild`), so `src/frontend/src/lib/caddyfileMode.js` is gitignored here rather than vendored by hand — it always reflects whatever `caddyfile-codemirror` last synced from the gem. If you're building offline, run `npm run dev`/`npm run build` once with connectivity first so the fetch has a local copy to fall back on.
