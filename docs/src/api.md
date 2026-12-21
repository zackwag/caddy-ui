# API reference

Management endpoints use [cookie-session authentication and CSRF protection](configuration.md#authentication). For multi-instance behavior, see [instances](instances.md).

{{#include ../../README.md:api-endpoints}}

## Route list

`GET /api/routes` describes each route in Caddy's running config, rather than returning the config itself:

```json
{
  "server": "srv0",
  "hosts": ["app.example.com"],
  "upstreams": ["10.0.0.5:8080"],
  "check": { "host": "app.example.com", "scheme": "https", "port": 443 },
  "source": "managed",
  "managed": { "id": "caddy-ui-…", "domain": "app.example.com", "upstream": "10.0.0.5:8080", "stripPrefix": "" },
  "operations": ["edit", "delete"]
}
```

- `upstreams` lists every `reverse_proxy` dial, including ones in nested subroutes.
- `check` is how route checks request the route, or `null` when they skip it: a wildcard or placeholder host, no host, or a server without a TCP listen port. Hosts excluded from route checks still have a `check`; the exclusion is a setting, applied where status is shown.
- `source` is where the route comes from:
  - `managed`: added by caddy/ui, so it has an `@id`, and `managed` holds the values its form edits.
  - `caddyfile`: a Caddyfile site block serves exactly its hosts.
  - `config`: no site block's address is exactly its hosts. The route was loaded through Caddy's admin API or a JSON config, its site address adds a port, or it has no hosts (`:80`). It can't be edited here.
  - `unknown`: the Caddyfile couldn't be read. The list still loads, but the route is read-only until it can be.
- `operations` lists what the route supports: `edit` and `delete` (`managed` and `caddyfile`) and `maintenance` (`caddyfile`). Any route with hosts can still be given a title.

Notes, maintenance and uptime are keyed by a route's hosts joined with `, `. A route without hosts has nowhere to keep them.

The Caddyfile is read at most once per read of Caddy's config, which is reused for up to 5 seconds and read again after any change made through caddy/ui.

## Empty and unavailable results

An empty result means the resource is empty, not that it couldn't be read:

- `GET /api/routes` returns `[]` only when Caddy has no HTTP routes. If Caddy's config can't be read, it returns `503` with `{ "code": "CADDY_CONFIG_UNAVAILABLE" }`.
- `GET /api/tls` returns `[]` when Caddy hasn't stored any certificates yet. Caddy only creates its data directory when it first stores something, so a missing data path also returns `[]`; in local mode the backend log notes when that path may be a missing volume mount. If certificate storage exists but can't be read (permissions, or the container can't be reached), it returns `500` with `{ "code": "CERTIFICATE_READ_FAILED" }`. Check the backend log for the reason and path.
- When certificate storage is readable but Caddy's config isn't, `GET /api/tls` still lists the certificates with `isManaged: null`. Without Caddy's config, caddy/ui can't tell whether a certificate is still in use, so none are marked `orphaned`.
- `GET /api/route-notes` returns `{}` when no notes file exists yet. A notes file that isn't a valid JSON object is set aside at startup as `route-notes.json.corrupt-<time>`, and the backend log names it; the notes start empty rather than being overwritten. The backend reads the file once at startup, so edit it only while the backend is stopped: its next note change overwrites edits made while it runs.
- `GET /api/caddyfile/variables` returns `500` with `ENV_FILE_READ_FAILED` when the instance has an env file that can't be read, and `CADDYFILE_READ_FAILED` when a Docker-mode container's environment can't be read.
- `GET /api/caddyfile/history` returns `[]` when there are no snapshots. If the history directory can't be read, it returns `500` with `{ "code": "CADDYFILE_HISTORY_READ_FAILED" }`.
- `GET /api/logs` returns `200` with `{ "lines": [], "path": "..." }` for an empty readable file. A missing file returns `404` with `LOG_FILE_MISSING`, and a Docker-mode container that can't be reached returns `503` with `LOG_SOURCE_UNAVAILABLE`. Permissions, command or other read failures return `500` with `LOG_READ_FAILED`. Failure responses include a request ID; the application logs retain the underlying reason and instance path.
- `GET /api/logs/stream` reports failures as SSE events on the established HTTP stream. Events include `code`, `error` and `requestId`, using `LOG_FILE_MISSING` for a missing file, `LOG_SOURCE_UNAVAILABLE` for an unreachable container and `LOG_STREAM_ERROR` for other failures. The UI stops failed live mode; start it again after correcting the problem.

The Caddy log source reads the selected instance's configured log file, or Docker's captured stdout and stderr when the instance's [log source](instances.md#log-source) is `container`. `GET /api/logs` then returns `lines` without a `path`, and `LOG_FILE_MISSING` doesn't apply.

With `?excludeOwn=true`, both Caddy log endpoints leave out lines that record caddy/ui's own requests: admin API requests, which send `User-Agent: caddy-ui`, and route checks, which send `caddy-ui-route-check`. The snapshot reads up to 2,000 lines to fill its 200. The Logs page's **Hide caddy/ui** button, on by default, sets it. Lines logged before an upgrade show the old `User-Agent: node` and stay visible. Any client can send these user agents, so the filter is a convenience, not an audit boundary; the log itself keeps every line. For a log file, a writable directory mount alone does not enable file logging: Caddy must be configured to write to the selected path. The UI displays unavailable reads separately from an empty file. Refresh retries the read and clears the error after success.

## Configuration change verification

After a configuration change, the backend reads the result back and reports
it as `verification: { "file": ..., "live": ... }` in the response. Each value
is one of:

| Value | Meaning |
| --- | --- |
| `verified` | The readback matches what the change should have produced. |
| `mismatch` | The readback differs, for example because another process changed it in between. |
| `unavailable` | The readback couldn't be made or interpreted. Nothing is known either way. |
| `not-applied` | The change deliberately wasn't applied: a force save that Caddy rejected. |
| `unchanged` | The operation didn't touch this representation. |
| `uncertain` | Applying timed out and the readback didn't show the change yet. Caddy may still apply or reject it. |

A `mismatch` or `unavailable` result doesn't fail the request, because the
change was already made. The response keeps its success status and adds
`warningCode: "CONFIG_VERIFICATION_MISMATCH"` or
`"CONFIG_VERIFICATION_UNAVAILABLE"` with a `warning`. A mismatch takes priority
over other warnings. The backend never retries the write or overwrites the
readback, since the difference may be someone else's change. Logs name the
representation and the JSON path of the first difference, never configuration
values.

| Endpoint | How it applies the change | File check | Live check |
| --- | --- | --- | --- |
| `PUT /api/caddyfile`, `PUT /api/metrics/config`, `PUT /api/logs/config`, Caddyfile route edits and maintenance | Writes the Caddyfile and reloads it | Exact text, after any formatting and sorting | Running config (`GET /config/`) equals Caddy's adaptation of the saved file |
| `PUT /api/caddyfile?validate=false` rejected by Caddy | Writes the Caddyfile only | Exact text | `not-applied` |
| `POST /api/routes`, `PATCH /api/routes/:id`, `DELETE /api/routes/:id` | Writes the Caddyfile block and changes the route through the admin API | Exact text, or `unchanged` for a route without a Caddyfile block | The route's `/id/` object equals the sent route, or is gone after a delete |
| `POST /api/caddyfile/reloads` | Reloads the file on disk | `unchanged` | Running config equals Caddy's adaptation of that file |

### Changes that time out

Admin API calls time out after 10 seconds, but a timeout doesn't stop Caddy
from finishing the request. caddy/ui therefore treats a timed-out change as
uncertain rather than rejected:

- This applies only after dispatching a write. Route-creation preflight reads
  finish inside the change queue before the Caddyfile is written; if a read
  fails or times out, no route mutation is sent and the file stays unchanged.
- The new Caddyfile stays on disk instead of being rolled back. If Caddy applies
  the change late, the file and running config agree. If it never does, the
  file is ahead of the running config, as after a force save, and **Reload**
  applies it.
- The request isn't retried, and Docker-mode instances don't fall back to
  `caddy reload`, since either could apply the change twice.
- One readback runs immediately. If it already matches, the result is
  `verified`; otherwise `live` is `uncertain` with
  `warningCode: "CADDY_APPLY_UNCERTAIN"`. The history version records an
  unknown outcome.
- caddy/ui keeps waiting for the timed-out request in the background for up to
  60 seconds. When it settles, successfully or not, cached reads of the
  configuration are invalidated so the UI shows the result. A read made in
  between may show the old configuration; even without that invalidation,
  cached reads expire after 5 seconds.

caddy/ui can't tell whether Caddy completes a request it stopped waiting for.
The application log records when a timed-out write later completes or fails.

### Admin API route edits and concurrent changes

`POST /api/routes`, `PATCH /api/routes/:id` and `DELETE /api/routes/:id` read
Caddy's config and then change it. Each write sends `If-Match` with the ETag of
the read it's based on, so Caddy applies it only if that part of the config is
unchanged:

- Adding a route uses the ETag of `/config/apps/http/servers`, read in the
  change queue to check that the primary server exists.
- Updating or deleting a route uses the ETag of its `/id/` object. Caddy
  reports that ETag against the route's position in its server's route list,
  so a route inserted or removed ahead of it also counts as a change.

If another client changed that part of the config in between, Caddy refuses
the write with `412`. caddy/ui restores the Caddyfile, as for any rejected
change, and returns `409` with `{ "code": "CONFIG_CHANGED" }`. It doesn't
retry, since a retry would apply the edit to a state nobody reviewed. The
Routes page reloads the list and closes an edit based on the old state.

Caddy versions that don't send ETags (before 2.6) get the same writes without
`If-Match`, as before. Changes applied by reloading the Caddyfile aren't
guarded this way, because Caddy's `/load` ignores `If-Match`.

### Editor saves and concurrent edits

`GET /api/caddyfile` returns an `ETag` of the file text it served, a SHA-256
in the form `"sha256:<hex>"`. The response is never cached.

`PUT /api/caddyfile` accepts that value in `If-Match`. The backend compares it
with the file it's about to replace, inside the same per-instance queue as
other caddy/ui changes. If the file changed since it was served, for example
by a manual edit on the host, automation or a save from another browser tab,
the save returns `409` with `{ "code": "CADDYFILE_CHANGED" }` and changes
nothing: no write, no reload and no history version.

- A weak ETag (`W/"..."`) matches its strong form, since nginx weakens ETags
  when it compresses a response.
- `If-Match: *` matches any existing file.
- A save without `If-Match` behaves as before. Restore and import don't send
  it, since they replace the file deliberately.

The editor sends `If-Match` with every save, including a force save. When a
save is refused, it shows the current file and lets you compare it with your
edits, load it in place of your edits or overwrite it with your edits.
Overwriting sends the ETag of the file you were shown, so a file that changed
again is refused again.

The check can't stop an external write that lands between the backend's read
and its write. That window is small, and the readback after the save reports
it as a file `mismatch`.

Checks run in the same per-instance queue as other changes, so they never
compare against another caddy/ui change in progress. They can't rule out a
change made outside caddy/ui between the write and the readback; that is what
`mismatch` reports. The file and the admin API are updated separately, so a
change is never atomic across both.

## Logging configuration

`GET /api/logs/config` returns defaults when the Caddyfile has no default logger.
A Caddyfile read failure returns `500` with `CADDYFILE_READ_FAILED`; a configuration
the structural scanner cannot interpret returns `500` with
`LOG_CONFIG_PARSE_FAILED`. Both include a request ID and retain the cause in the
application logs. Parsing failures never masquerade as disabled logging. The
configuration panel shows a localized error instead of loading indefinitely.

`PUT /api/logs/config` requires a boolean `enabled`. When enabling logging, provide
a nonempty string `path` without control characters, a single size token such as
`50mb` or `1.5GiB` for `rollSize`, a non-negative safe integer for `rollKeep`,
`json` or `console` for `format`, and `DEBUG`, `INFO`, `WARN` or `ERROR` for `level`.
Paths containing spaces are supported. Invalid request values return `400` with
`VALIDATION_FAILED` before a write is prepared. Disabling requires only
`{ "enabled": false }`; unused option values are not serialized.

Caddy still validates the edited configuration before it is written and applied.
A semantic rejection returns `422` with `CADDYFILE_VALIDATION_FAILED`, leaving the
file and live configuration unchanged. Logging edits replace the existing default
logger, including a bare `log` or `log default`, and preserve named loggers and
unrelated source bytes. New logger text follows the local indentation and line
endings; the whole file is not formatted.
