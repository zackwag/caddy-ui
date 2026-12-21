# Federation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One caddy-ui manages Caddy instances across hosts by proxying to remote caddy-ui backends.

**Architecture:** The central caddy-ui backend proxies API requests for remote instances to their remote caddy-ui backend using management-scoped API tokens. The remote backend already handles Caddyfile, logs, certs, and caddy binary operations. New work is: broadened API token scope on the remote side, instance model extensions, a proxy middleware, SSRF-safe transport, and frontend UI for remote instance enrollment.

**Tech Stack:** Node.js/Express (backend), React 19 (frontend), native `fetch` for proxying

**Spec:** Design approved in conversation for issue #476

## Global Constraints

- ES modules throughout, 4-space indentation, single quotes, semicolons
- Follow existing patterns in the files being edited
- New error codes must be registered in `errorRegistry.js`
- New locale keys go in `en.js` only (no machine translation)
- Federation tokens stored server-side only, never sent to browser
- `isBlockedAddress` SSRF checks on `backendUrl` before any outbound request
- Braced if-statements always, even single-line bodies

## Review Focus

1. A remote backend URL pointing at the central backend itself (loop) — should be rejected at enrollment
2. A federation token that expires mid-session — proxy should surface `REMOTE_AUTH_FAILED`, not a generic 500
3. SSE log streams from a remote that disconnects — the proxy must clean up both sides
4. Race between instance removal and an in-flight proxied request — proxy catches and returns `INSTANCE_NOT_FOUND`
5. A `backendUrl` that resolves to a metadata endpoint — `resolveBackendDestination` must block it

---

### Task 1: Management-scoped API tokens

**Files:**
- Modify: `src/backend/src/apiTokenPolicy.js`
- Modify: `src/backend/src/middleware/apiToken.js`
- Test: `src/backend/test/apiTokens.test.js`

**Interfaces:**
- Produces: `API_TOKEN_SCOPES` now includes `'management'`; `apiTokenScope(method, path)` returns `'management'` for all methods/paths; token middleware allows writes for management-scoped tokens

- [ ] **Step 1: Write failing test for management scope acceptance**

```js
it('accepts management-scoped tokens for write operations', async () => {
    const f = await fixture();
    const mgmt = await f.issue(input({ scopes: ['management'] }));
    const res = await bearer(f.url, mgmt.token, '/status', { method: 'PUT' });
    expect(res.status).not.toBe(403);
});
```

- [ ] **Step 2: Run test, verify it fails**

Run: `cd src/backend && npx vitest run test/apiTokens.test.js -t "accepts management-scoped"`
Expected: FAIL — `'management'` not in `API_TOKEN_SCOPES`

- [ ] **Step 3: Add `'management'` to `API_TOKEN_SCOPES` in `apiTokenPolicy.js`**

Append to the frozen array. This is the only scope that covers all methods.

- [ ] **Step 4: Update `apiTokenScope()` to handle management**

When the caller's token includes `'management'`, `apiTokenScope` currently returns `null` for non-GET and for unrecognized paths. Change: return `'management'` for every method/path combination. The function doesn't see the token, so add a second parameter `tokenScopes` — when it includes `'management'`, return `'management'` unconditionally. Existing callers pass nothing and get the old behavior.

```js
export function apiTokenScope(method, path, tokenScopes) {
    if (tokenScopes?.includes('management')) {
        return 'management';
    }
    // existing logic unchanged
}
```

- [ ] **Step 5: Pass `token.scopes` to `apiTokenScope` in `apiToken.js` middleware**

```js
const scope = apiTokenScope(req.method, req.path, token.scopes);
```

- [ ] **Step 6: Run all API token tests**

Run: `cd src/backend && npx vitest run test/apiTokens.test.js`
Expected: All pass, including existing "never authorizes writes" test for non-management tokens

- [ ] **Step 7: Add test that management tokens still can't access auth management routes**

```js
it('management tokens bypass method restriction but auth routes still require session', async () => {
    const f = await fixture();
    const mgmt = await f.issue(input({ scopes: ['management'] }));
    expect((await bearer(f.url, mgmt.token, '/auth/tokens')).status).toBe(200);
    // Token can read tokens list but issuing new ones requires CSRF + session
    expect((await bearer(f.url, mgmt.token, '/auth/tokens', { method: 'POST' })).status).toBe(403);
});
```

- [ ] **Step 8: Run full test suite, commit**

Run: `cd src/backend && npm test && npm run lint`

```bash
git add src/backend/src/apiTokenPolicy.js src/backend/src/middleware/apiToken.js src/backend/test/apiTokens.test.js
git commit -m "feat: add management scope for API tokens"
```

---

### Task 2: Federation transport and error codes

**Files:**
- Modify: `src/backend/src/errorRegistry.js`
- Create: `src/backend/src/federationTransport.js`
- Test: `src/backend/test/federationTransport.test.js`

**Interfaces:**
- Consumes: `isBlockedAddress` from `webhookTransport.js`, `AppError` from `AppError.js`
- Produces: `resolveBackendDestination(rawUrl)` — validates URL, resolves DNS, checks SSRF; `federationFetch(backendUrl, path, { method, headers, body, signal, token })` — makes a request to a remote backend with auth; error codes `REMOTE_UNAVAILABLE`, `REMOTE_AUTH_FAILED`, `REMOTE_REQUEST_FAILED`

- [ ] **Step 1: Register error codes in `errorRegistry.js`**

```js
REMOTE_UNAVAILABLE: { status: 502, level: 'error' },
REMOTE_AUTH_FAILED: { status: 502, level: 'warn' },
REMOTE_REQUEST_FAILED: { status: 502, level: 'error' },
```

- [ ] **Step 2: Write failing test for `resolveBackendDestination`**

```js
import { resolveBackendDestination } from '../src/federationTransport.js';

it('resolves a valid HTTPS backend URL', async () => {
    const result = await resolveBackendDestination('https://remote.example.com:3001');
    expect(result.url.href).toContain('remote.example.com');
});

it('rejects loopback addresses', async () => {
    await expect(resolveBackendDestination('http://127.0.0.1:3001')).rejects.toThrow();
});

it('rejects non-http schemes', async () => {
    await expect(resolveBackendDestination('ftp://remote.example.com')).rejects.toThrow();
});
```

- [ ] **Step 3: Implement `resolveBackendDestination(rawUrl)` in `federationTransport.js`**

Same pattern as `resolveWebhookDestination` in `webhookTransport.js`: validate URL, resolve DNS, check each address against `isBlockedAddress`. Return `{ url, address, family }`. Throw `AppError('REMOTE_UNAVAILABLE')` on blocked addresses.

- [ ] **Step 4: Write failing test for `federationFetch`**

Spin up a local `serve()` as a fake remote, assert `federationFetch` reaches it with the token in the Authorization header.

```js
it('sends Bearer token and forwards method/path', async () => {
    const remote = await serve(app => {
        app.get('/api/status', (req, res) => {
            res.json({ auth: req.headers.authorization, ok: true });
        });
    });
    const result = await federationFetch(remote.url, '/status', { token: 'cui_test123' });
    expect(result.status).toBe(200);
    const data = await result.json();
    expect(data.auth).toBe('Bearer cui_test123');
    await remote.close();
});
```

- [ ] **Step 5: Implement `federationFetch`**

Uses native `fetch`. Builds URL as `${backendUrl}/api${path}${query}`. Sets `Authorization: Bearer ${token}`, forwards `Content-Type`, `Accept`. 10s timeout via `AbortSignal.timeout`. On connection error throws `REMOTE_UNAVAILABLE`. On 401/403 throws `REMOTE_AUTH_FAILED`. Passes through all other responses as-is for the proxy to pipe.

- [ ] **Step 6: Write test for connection failure**

```js
it('throws REMOTE_UNAVAILABLE on connection failure', async () => {
    await expect(federationFetch('http://127.0.0.1:1', '/status', { token: 'x' }))
        .rejects.toHaveProperty('code', 'REMOTE_UNAVAILABLE');
});
```

- [ ] **Step 7: Run tests, commit**

Run: `cd src/backend && npx vitest run test/federationTransport.test.js && npm run lint`

```bash
git add src/backend/src/errorRegistry.js src/backend/src/federationTransport.js src/backend/test/federationTransport.test.js
git commit -m "feat: add federation transport with SSRF protection"
```

---

### Task 3: Instance model — remote instance fields

**Files:**
- Modify: `src/backend/src/instances.js`
- Create: `src/backend/src/federationTokens.js`
- Modify: `src/backend/src/routes/instances.js`
- Modify: `src/backend/src/index.js` (load federation tokens at boot)
- Test: `src/backend/test/instances.test.js`
- Test: `src/backend/test/federationTokens.test.js`

**Interfaces:**
- Consumes: `createJsonStore` from `jsonFile.js`, `validateUrl` from `validation.js`, `resolveBackendDestination` from `federationTransport.js`
- Produces: `isRemoteInstance(instance)` — returns `Boolean(instance.backendUrl)`; `normalizeInstance` accepts optional `backendUrl` and `remoteInstanceId`; `getFederationToken(instanceId)` / `setFederationToken(instanceId, token)` / `removeFederationToken(instanceId)` from `federationTokens.js`

- [ ] **Step 1: Write failing test for remote instance normalization**

```js
it('normalizes a remote instance with backendUrl and remoteInstanceId', () => {
    const instance = normalizeInstance({
        id: 'remote-1', name: 'Remote', adminUrl: 'http://unused:2019',
        backendUrl: 'https://remote.example.com:3001',
        remoteInstanceId: 'default',
    });
    expect(instance.backendUrl).toBe('https://remote.example.com:3001');
    expect(instance.remoteInstanceId).toBe('default');
});

it('defaults backendUrl and remoteInstanceId to empty string', () => {
    const instance = normalizeInstance({ id: 'local', name: 'Local', adminUrl: 'http://caddy:2019' });
    expect(instance.backendUrl).toBe('');
    expect(instance.remoteInstanceId).toBe('');
});
```

- [ ] **Step 2: Run test, verify fail**

Run: `cd src/backend && npx vitest run test/instances.test.js -t "normalizes a remote"`

- [ ] **Step 3: Extend `normalizeInstance` in `instances.js`**

Add after `envPath`:
```js
backendUrl: instance.backendUrl ? checked('backendUrl', validateUrl) : '',
remoteInstanceId: typeof instance.remoteInstanceId === 'string' ? instance.remoteInstanceId : '',
```

Export `isRemoteInstance`:
```js
export function isRemoteInstance(instance) {
    return Boolean(instance.backendUrl);
}
```

Remote instances don't need local paths, so skip path validation when `backendUrl` is set: `configPath`, `logPath`, `dataPath`, `containerName` get their defaults but aren't used.

- [ ] **Step 4: Implement `federationTokens.js`**

```js
// Token store: { [instanceId]: tokenString }
// Stored at FEDERATION_TOKENS_PATH, separate from instances.json
const store = createJsonStore(FEDERATION_TOKENS_PATH, { parse, serialize });
export function loadFederationTokens() { return store.load(); }
export function getFederationToken(instanceId) { return store.get()[instanceId] || null; }
export async function setFederationToken(instanceId, token) { ... }
export async function removeFederationToken(instanceId) { ... }
```

Validate token format: must match `cui_[A-Za-z0-9_-]{43}`.

- [ ] **Step 5: Write test for `federationTokens.js`**

```js
it('stores and retrieves a federation token', async () => {
    await setFederationToken('remote-1', 'cui_' + 'a'.repeat(43));
    expect(getFederationToken('remote-1')).toBe('cui_' + 'a'.repeat(43));
});
it('removes a federation token', async () => {
    await removeFederationToken('remote-1');
    expect(getFederationToken('remote-1')).toBeNull();
});
```

- [ ] **Step 6: Update `routes/instances.js` POST/PUT to accept remote fields**

Accept `backendUrl`, `remoteInstanceId`, `federationToken` in the request body. When `federationToken` is provided, call `setFederationToken(id, token)` after the instance is saved. On instance removal, call `removeFederationToken(id)`.

- [ ] **Step 7: Wire federation token cleanup to `onInstanceRemoved` in `index.js`**

```js
import { loadFederationTokens, removeFederationToken } from './federationTokens.js';
// In the removal listeners array:
onInstanceRemoved(removeFederationToken);
// At boot:
await loadFederationTokens();
```

- [ ] **Step 8: Run all tests, commit**

Run: `cd src/backend && npm test && npm run lint`

```bash
git add src/backend/src/instances.js src/backend/src/federationTokens.js src/backend/src/routes/instances.js src/backend/src/index.js src/backend/test/instances.test.js src/backend/test/federationTokens.test.js
git commit -m "feat: extend instance model with remote/federation fields"
```

---

### Task 4: Federation proxy middleware

**Files:**
- Create: `src/backend/src/middleware/federation.js`
- Modify: `src/backend/src/index.js` (mount after instanceMiddleware)
- Test: `src/backend/test/federationProxy.test.js`

**Interfaces:**
- Consumes: `isRemoteInstance` from `instances.js`, `getFederationToken` from `federationTokens.js`, `federationFetch` from `federationTransport.js`
- Produces: `federationMiddleware(req, res, next)` — proxies requests for remote instances, calls `next()` for local

- [ ] **Step 1: Write failing test — local instance passes through**

```js
it('calls next() for local instances', async () => {
    const server = await serve(app => {
        app.use((req, res, next) => { req.instance = localInstance; next(); });
        app.use(federationMiddleware);
        app.get('/api/test', (req, res) => res.json({ local: true }));
    });
    const res = await fetch(server.url + '/api/test');
    expect((await res.json()).local).toBe(true);
    await server.close();
});
```

- [ ] **Step 2: Write failing test — remote instance proxies**

Spin up a fake "remote" backend via `serve()`. Configure a remote instance pointing at it. Assert the proxy forwards the request and returns the remote's response.

```js
it('proxies GET to remote backend with federation token', async () => {
    const remote = await serve(app => {
        app.get('/api/status', (req, res) => {
            res.json({ remote: true, auth: req.headers.authorization });
        });
    });
    // ... mount federationMiddleware with req.instance = { backendUrl: remote.url, ... }
    const res = await fetch(central.url + '/api/status');
    const data = await res.json();
    expect(data.remote).toBe(true);
    expect(data.auth).toMatch(/^Bearer cui_/);
});
```

- [ ] **Step 3: Write failing test — remote POST with body**

```js
it('proxies POST body to remote backend', async () => {
    const remote = await serve(app => {
        app.post('/api/caddyfile', (req, res) => res.json({ received: req.body }));
    });
    // POST through the proxy
    const res = await fetch(central.url + '/api/caddyfile', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'test' }),
    });
    expect((await res.json()).received).toEqual({ content: 'test' });
});
```

- [ ] **Step 4: Write failing test — SSE stream proxying**

```js
it('pipes SSE streams from remote', async () => {
    const remote = await serve(app => {
        app.get('/api/logs/stream', (req, res) => {
            res.setHeader('Content-Type', 'text/event-stream');
            res.write('data: line1\n\n');
            setTimeout(() => { res.write('data: line2\n\n'); res.end(); }, 50);
        });
    });
    // Read first two events through the proxy
    const res = await fetch(central.url + '/api/logs/stream');
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const text = await res.text();
    expect(text).toContain('data: line1');
    expect(text).toContain('data: line2');
});
```

- [ ] **Step 5: Write failing test — remote unavailable**

```js
it('returns REMOTE_UNAVAILABLE when remote is down', async () => {
    // instance.backendUrl points to a port nothing listens on
    const res = await fetch(central.url + '/api/status');
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe('REMOTE_UNAVAILABLE');
});
```

- [ ] **Step 6: Implement `federationMiddleware` in `middleware/federation.js`**

```js
import { isRemoteInstance } from '../instances.js';
import { getFederationToken } from '../federationTokens.js';
import { federationFetch } from '../federationTransport.js';
import { AppError } from '../AppError.js';

export function federationMiddleware(req, res, next) {
    if (!isRemoteInstance(req.instance)) {
        return next();
    }
    const token = getFederationToken(req.instance.id);
    if (!token) {
        throw new AppError('REMOTE_AUTH_FAILED');
    }
    proxyToRemote(req, res, token).catch(next);
}
```

`proxyToRemote`: builds path from `req.path + req._parsedUrl.search`, calls `federationFetch` with the remote's `backendUrl`, the instance's `remoteInstanceId` as `X-Instance-Id`. Pipes response: sets status, forwards `Content-Type`, for SSE responses pipes `response.body` to `res` with cleanup on client disconnect. For JSON responses, pipes the body through.

- [ ] **Step 7: Mount in `index.js`**

After `app.use('/api', authMiddleware, instanceMiddleware);` add:
```js
import { federationMiddleware } from './middleware/federation.js';
app.use('/api', federationMiddleware);
```

This must come before the feature routers so remote instances never reach them.

- [ ] **Step 8: Run all tests, commit**

Run: `cd src/backend && npm test && npm run lint`

```bash
git add src/backend/src/middleware/federation.js src/backend/src/index.js src/backend/test/federationProxy.test.js
git commit -m "feat: add federation proxy middleware"
```

---

### Task 5: Frontend — remote instance UI

**Files:**
- Modify: `src/frontend/src/i18n/locales/en.js`
- Modify: `src/frontend/src/components/Instances.jsx`
- Modify: `src/frontend/src/settings.js` (if `INSTANCE_DEFAULTS` needs updating)

**Interfaces:**
- Consumes: existing `apiFetch` from `utils/api.js`, instance POST/PUT API from Task 3
- Produces: Updated Instances page UI with remote instance support

- [ ] **Step 1: Add locale keys to `en.js`**

Under the `instances` section:
```js
remote: 'Remote',
backendUrl: 'Backend URL',
backendUrlPlaceholder: 'https://remote-host:3001',
backendUrlHint: 'The caddy/ui backend URL on the remote host.',
remoteInstanceId: 'Remote Instance',
remoteInstanceIdHint: 'Which instance on the remote backend to manage. Leave empty for the default.',
federationToken: 'Federation Token',
federationTokenPlaceholder: 'cui_...',
federationTokenHint: 'A management-scoped API token created on the remote backend.',
remoteInstanceAdded: 'Remote instance added',
connectionFailed: 'Could not connect to the remote backend',
remoteBadge: 'remote',
```

- [ ] **Step 2: Update the instance form modal in `Instances.jsx`**

Add a toggle or detection: when `form.backendUrl` is non-empty, the instance is remote. In that case:
- Show: `backendUrl`, `remoteInstanceId`, `federationToken` fields
- Hide: `containerName`, `configPath`, `logPath`, `logSource`, `dataPath`, `envPath`, `serverName` (the remote backend owns these)
- Keep: `name`, `adminUrl` (hidden or auto-populated from remote)

The `adminUrl` for remote instances is not directly used (the proxy talks to `backendUrl`), but normalization requires it. Set it to a placeholder or let the enrollment flow populate it from the remote's status response.

- [ ] **Step 3: Add a "remote" badge to the instance list card**

When `inst.backendUrl` is truthy, show a `<span className="badge badge-blue">remote</span>` next to the instance name. Hide the local-only detail fields (configPath, containerName, dataPath, logPath) and show `backendUrl` instead.

- [ ] **Step 4: Update the `save` function to send remote fields**

Pass `backendUrl`, `remoteInstanceId`, `federationToken` in the POST/PUT body when they're present.

- [ ] **Step 5: Update `EMPTY_FORM` to include remote fields**

```js
const EMPTY_FORM = {
    name: "", adminUrl: "", containerName: "", envPath: "",
    backendUrl: "", remoteInstanceId: "", federationToken: "",
    ...INSTANCE_DEFAULTS,
};
```

- [ ] **Step 6: Run frontend lint, verify no literal violations**

Run: `cd src/frontend && npm run lint -- --max-warnings=0`

- [ ] **Step 7: Run frontend tests, commit**

Run: `cd src/frontend && npm test && npm run lint -- --max-warnings=0`

```bash
git add src/frontend/src/i18n/locales/en.js src/frontend/src/components/Instances.jsx
git commit -m "feat: add remote instance UI to Instances page"
```

---

### Task 6: Remote instance status and sidebar

**Files:**
- Modify: `src/backend/src/routes/instances.js` (`GET /api/instances/status`)
- Modify: `src/frontend/src/components/Sidebar.jsx` (remote badge in dropdown)
- Test: `src/backend/test/instances.test.js`

**Interfaces:**
- Consumes: `isRemoteInstance` from `instances.js`, `federationFetch` from `federationTransport.js`, `getFederationToken` from `federationTokens.js`
- Produces: `GET /api/instances/status` returns `{ id, online, remote }` per instance

- [ ] **Step 1: Write failing test for remote instance status check**

```js
it('checks remote instance status via federation transport', async () => {
    // Add a remote instance, start a fake remote, assert /instances/status returns online: true
});
```

- [ ] **Step 2: Update `GET /api/instances/status`**

For remote instances, check status by calling `federationFetch(backendUrl, '/version', { token })` instead of `isCaddyOnline(adminUrl)`. Catch errors and return `online: false`. Add `remote: isRemoteInstance(instance)` to each result.

```js
router.get('/status', async (req, res) => {
    res.json(await Promise.all(getInstances().map(async (instance) => {
        const remote = isRemoteInstance(instance);
        let online;
        if (remote) {
            const token = getFederationToken(instance.id);
            try {
                const response = await federationFetch(instance.backendUrl, '/version', { token });
                online = response.ok;
            } catch {
                online = false;
            }
        } else {
            online = await isCaddyOnline(instance.adminUrl);
        }
        return { id: instance.id, online, remote };
    })));
});
```

- [ ] **Step 3: Update Sidebar to show remote badge**

When the instance status includes `remote: true`, show a small "remote" indicator in the instance dropdown.

- [ ] **Step 4: Run all tests, commit**

Run: `cd src/backend && npm test && npm run lint`
Run: `cd src/frontend && npm test && npm run lint -- --max-warnings=0`

```bash
git add src/backend/src/routes/instances.js src/frontend/src/components/Sidebar.jsx src/backend/test/instances.test.js
git commit -m "feat: show remote instance status in sidebar"
```
