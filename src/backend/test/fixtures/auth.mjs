import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuthStore } from '../../src/authStore.js';
import { createAuthSessions } from '../../src/authSessions.js';
import { authMiddleware, initializeAuthentication, sessionMiddleware } from '../../src/middleware/auth.js';
import { createCrossSiteMiddleware } from '../../src/middleware/crossSite.js';
import { parseExternalUrls } from '../../src/externalUrls.js';
import { createCsrfMiddleware } from '../../src/middleware/csrf.js';
import { createApiTokenMiddleware } from '../../src/middleware/apiToken.js';
import { instanceMiddleware } from '../../src/middleware/instance.js';
import { createAuthRouter } from '../../src/routes/auth.js';
import { createFederationSessions } from '../../src/federationSessions.js';
import { createFederationRouter, exchangeFederationCode, revokeFederationSession } from '../../src/routes/federation.js';
import { serve } from './server.mjs';

export async function authFixture({ env = {}, now, store, federationCentrals = [], remotes } = {}) {
    const directory = await mkdtemp(join(tmpdir(), 'caddy-auth-http-'));
    const path = join(directory, 'auth.json');
    store ??= createAuthStore(path, { now });
    const service = await initializeAuthentication({ store, env, now, sessions: createAuthSessions({ now }), externalUrls: parseExternalUrls(env.CADDY_UI_EXTERNAL_URL) });
    // Mounted as in index.js
    const federation = createFederationSessions({ centrals: federationCentrals, now });
    service.sessions.onAllSessionsRevoked(() => federation.revokeAll());
    service.sessions.onSessionEnded(id => federation.revokeApprovedBy(id));
    const server = await serve(app => {
        app.use('/api', createCrossSiteMiddleware(env.CADDY_UI_EXTERNAL_URL));
        app.use('/api', createApiTokenMiddleware(service, federation));
        app.post('/api/federation/sessions', exchangeFederationCode(federation));
        app.delete('/api/federation/sessions/current', revokeFederationSession(federation));
        app.use('/api', createCsrfMiddleware(service.sessions));
        app.use('/api/auth', createAuthRouter(() => service));
        app.use('/api/federation', sessionMiddleware, createFederationRouter(federation, remotes));
        app.get('/api/protected', authMiddleware, (_req, res) => res.json({ ok: true }));
        app.put('/api/protected', authMiddleware, (_req, res) => res.json({ ok: true }));
        app.put('/api/application', sessionMiddleware, (_req, res) => res.json({ ok: true }));
        app.get('/api/actor', authMiddleware, (req, res) => res.json({ actor: req.actor }));
        for (const path of ['/status', '/metrics', '/metrics/raw']) {
            app.get('/api' + path, authMiddleware, instanceMiddleware, (req, res) => res.json({ instanceId: req.instance.id }));
        }
        app.get('/api/stream', authMiddleware, (req, res) => {
            res.setHeader('Content-Type', 'text/event-stream');
            res.write('data: connected\n\n');
            req.on('close', () => res.end());
        });
    });
    return { service, store, federation, directory, path, url: server.url,
        async close() {
            await server.close();
            await rm(directory, { recursive: true, force: true });
        },
    };
}

export function authClient(url) {
    let cookie = '';
    let csrfToken;
    return {
        get cookie() { return cookie; },
        async request(path, { method = 'GET', body, csrf = true, headers = {} } = {}) {
            if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrf && !csrfToken) {
                const result = await this.request('/auth/csrf');
                csrfToken = result.data.csrfToken;
            }
            const response = await fetch(url + '/api' + path, { method,
                headers: { cookie, ...(body ? { 'Content-Type': 'application/json' } : {}),
                    ...(!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrf ? { 'X-CSRF-Token': csrfToken } : {}), ...headers },
                ...(body ? { body: JSON.stringify(body) } : {}),
            });
            if (response.headers.getSetCookie().length) {
                cookie = response.headers.getSetCookie().at(-1).split(';')[0];
                csrfToken = undefined;
            }
            const data = await response.json();
            return { status: response.status, data, headers: response.headers };
        },
    };
}
