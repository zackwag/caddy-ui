import { createHash, timingSafeEqual } from 'node:crypto';
import { AppError } from './AppError.js';
import { createAuthStore, validateCredentials } from './authStore.js';
import { createAuthSessions } from './authSessions.js';
import { API_TOKEN_SCOPES, MAX_API_TOKENS, validApiTokenInput } from './apiTokenPolicy.js';
import { servesOnlyHttps } from './externalUrls.js';
import { findInstance } from './instances.js';
import logger from './logger.js';
import { createOidcService, parseOidcConfig } from './oidc.js';
import { createPasskeyService } from './passkeys.js';
import { PasskeyValidationError } from './passkeyPolicy.js';
import { recordAuthentication } from './authEvents.js';
import { createSerialQueue } from './serialQueue.js';
import { createTotpService } from './totp.js';
import { TotpCooldownError } from './totpPolicy.js';

function sameSecret(actual, expected) {
    if (typeof actual !== 'string') {
        return false;
    }
    const hash = value => createHash('sha256').update(value).digest();
    return timingSafeEqual(hash(actual), hash(expected));
}

// `env` supplies legacy credentials and the OIDC provider. `externalUrls` (CADDY_UI_EXTERNAL_URL,
// parsed) and `publicMetrics` (CADDY_UI_PUBLIC_METRICS) come from the caller,
// which reads them once for the whole app.
export async function createAuthService({ store = createAuthStore(), env = process.env, sessions, now = Date.now, externalUrls = [], publicMetrics = false } = {}) {
    const oidcConfig = parseOidcConfig(env, externalUrls);
    await store.loadAuth();
    let legacy = null;
    if (!store.isInitialized()) {
        const names = ['CADDY_UI_USER', 'CADDY_UI_PASSWORD', 'JWT_SECRET'];
        const provided = names.filter(name => env[name] !== undefined);
        const invalid = names.filter(name => !env[name]?.trim());
        if (provided.length && invalid.length) {
            throw new Error(`Authentication configuration is incomplete or invalid. Refusing to start. Missing, empty or whitespace-only: ${invalid.join(', ')}. Supply all three legacy variables or remove all three for credential setup.`);
        }
        if (provided.length) {
            legacy = { username: env.CADDY_UI_USER, password: env.CADDY_UI_PASSWORD };
        }
    }
    sessions ??= createAuthSessions({ now, secure: servesOnlyHttps(externalUrls) });
    const serialize = createSerialQueue();
    function validate(username, password) {
        try { validateCredentials(username, password); }
        catch { throw new AppError('VALIDATION_FAILED'); }
    }
    async function persist(operation) {
        try { return await operation(); }
        catch (cause) {
            if (cause instanceof TotpCooldownError) {
                throw new AppError('TOTP_RATE_LIMITED', { cause, context: { retryAfter: cause.retryAfter } });
            }
            throw new AppError(cause instanceof PasskeyValidationError ? 'PASSKEY_INVALID' : 'AUTH_PERSISTENCE_FAILED', { cause });
        }
    }
    function requireManagement(req, res) {
        const session = sessions.readSession(req);
        if (session?.permission !== 'management') {
            throw new AppError('UNAUTHORIZED');
        }
        sessions.watchSession(session, res);
    }
    async function authorizeChange(req, input, action) {
        if (input?.reauthToken !== undefined) {
            passkeys.consumeAuthorization(req, input.reauthToken, action);
            return;
        }
        if (!await store.verifyPassword(store.getUsername(), input?.currentPassword)) {
            throw new AppError('CURRENT_PASSWORD_INVALID');
        }
        if (store.isTotpEnabled() && !await persist(() => store.consumeTotp(input?.totpCode))) {
            throw new AppError('TOTP_INVALID');
        }
    }
    const passkeys = createPasskeyService({ store, sessions, externalUrls, serialize, persist, requireManagement, authorizeChange, now });
    const totp = createTotpService({ store, sessions, serialize, persist, requireManagement, authorizeChange, now });
    const oidc = createOidcService({ config: oidcConfig, store, sessions, externalUrls, serialize, now });

    return {
        sessions,
        oidc,
        passkeys,
        totp,
        getActor(req) {
            // The administrator approved this session on this backend's own page
            if (req.apiToken?.federation) {
                return { type: 'user', id: store.getAccountId(), name: store.getUsername() };
            }
            if (req.apiToken) {
                return { type: 'api-token', id: req.apiToken.id, name: req.apiToken.name };
            }
            const session = sessions.readSession(req);
            if (session?.permission !== 'management') {
                return null;
            }
            // Set for an OIDC sign-in, which isn't the local administrator
            return session.actor ?? { type: 'user', id: store.getAccountId(), name: store.getUsername() };
        },
        resolveActor(actor) {
            if (actor?.type === 'user' && actor.id === store.getAccountId()) {
                return { type: 'user', id: actor.id, name: store.getUsername() };
            }
            const token = actor?.type === 'api-token' && store.listApiTokens().find(token => token.id === actor.id);
            return token ? { type: 'api-token', id: token.id, name: token.name } : null;
        },
        verifyApiToken(token) { return store.verifyApiToken(token); },
        // Token metadata for background monitors, which have no request to authorize.
        apiTokenMetadata() { return store.listApiTokens(); },
        getCredentials(req, res) {
            requireManagement(req, res);
            return { username: store.getUsername() };
        },
        updateCredentials(req, res, input) {
            return serialize(async () => {
                requireManagement(req, res);
                if (!input || typeof input !== 'object' || Array.isArray(input)
                    || (typeof input.currentPassword !== 'string' && typeof input.reauthToken !== 'string')
                    || (input.username === undefined && input.password === undefined)) {
                    throw new AppError('VALIDATION_FAILED');
                }
                const currentUsername = store.getUsername();
                if (input.password !== undefined) {
                    await authorizeChange(req, input, 'password.change');
                } else if (!await store.verifyPassword(currentUsername, input.currentPassword)) {
                    throw new AppError('CURRENT_PASSWORD_INVALID');
                }
                const username = input.username === undefined ? currentUsername : input.username;
                validate(username, input.password === undefined ? input.currentPassword : input.password);
                await persist(() => store.updateCredentials(username, input.password));
                sessions.replaceAllSessions(req, res);
                return { username };
            });
        },
        listApiTokens(req, res) {
            requireManagement(req, res);
            return { tokens: store.listApiTokens(), scopes: API_TOKEN_SCOPES };
        },
        issueApiToken(req, res, input) {
            return serialize(async () => {
                requireManagement(req, res);
                if (!validApiTokenInput(input) || input.instanceIds.some(id => !findInstance(id))) {
                    throw new AppError('VALIDATION_FAILED');
                }
                if (store.listApiTokens().length >= MAX_API_TOKENS) {
                    throw new AppError('CONFLICT');
                }
                const issued = await persist(() => store.issueApiToken(input));
                logger.info('API token created', { tokenId: issued.id, scopes: issued.scopes, instanceIds: issued.instanceIds });
                return issued;
            });
        },
        revokeApiToken(req, res, id) {
            return serialize(async () => {
                requireManagement(req, res);
                if (!await persist(() => store.revokeApiToken(id))) {
                    throw new AppError('NOT_FOUND');
                }
                logger.info('API token revoked', { tokenId: id });
            });
        },
        getAuthState(req) {
            const session = sessions.readSession(req);
            return {
                authEnabled: true,
                authenticated: session?.permission === 'management',
                setupRequired: !store.isInitialized(),
                enrollmentRequired: !store.isInitialized() && legacy !== null,
                enrollmentAuthenticated: session?.permission === 'enrollment',
                totpEnabled: store.isTotpEnabled(),
                totpPending: totp.loginPending(req),
                publicMetrics,
                ...passkeys.state(),
                ...oidc.state(),
            };
        },
        requireManagement,
        login(req, res, { username, password } = {}) {
            return serialize(async () => {
                let permission;
                if (store.isInitialized()) {
                    if (!await store.verifyPassword(username, password)) {
                        recordAuthentication(req, 'password', 'failure');
                        throw new AppError('UNAUTHORIZED');
                    }
                    if (store.isTotpEnabled()) {
                        return totp.beginLogin(req, res);
                    }
                    permission = 'management';
                } else {
                    if (!legacy || !sameSecret(username, legacy.username) || !sameSecret(password, legacy.password)) {
                        throw new AppError('UNAUTHORIZED');
                    }
                    permission = 'enrollment';
                }
                sessions.createSession(req, res, permission);
                if (permission === 'management') {
                    recordAuthentication(req, 'password', 'success', store.listPasskeys().length > 0);
                }
            });
        },
        completeSetup(req, res, { username, password } = {}) {
            return serialize(async () => {
                if (store.isInitialized()) {
                    throw new AppError('CONFLICT');
                }
                if (legacy && sessions.readSession(req)?.permission !== 'enrollment') {
                    throw new AppError('UNAUTHORIZED');
                }
                validate(username, password);
                const recoveryKey = await persist(() => store.initializeAuth(username, password));
                legacy = null;
                sessions.replaceAllSessions(req, res);
                return recoveryKey;
            });
        },
        recoverPassword(req, res, { recoveryKey, password } = {}) {
            return serialize(async () => {
                validate(store.getUsername() || 'administrator', password);
                const replacement = await persist(() => store.replaceCredentials(recoveryKey, password));
                if (!replacement) {
                    recordAuthentication(req, 'recovery', 'failure');
                    throw new AppError('UNAUTHORIZED');
                }
                sessions.revokeAllSessions();
                sessions.revokeSession(req, res);
                recordAuthentication(req, 'recovery', 'success');
                return replacement;
            });
        },
        logout(req, res) { sessions.revokeSession(req, res); },
    };
}
