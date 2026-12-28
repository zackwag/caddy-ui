import { createHash } from 'node:crypto';
import * as client from 'openid-client';
import { AppError } from './AppError.js';
import { recordAuthentication } from './authEvents.js';

const REQUIRED = ['CADDY_UI_OIDC_ISSUER', 'CADDY_UI_OIDC_CLIENT_ID', 'CADDY_UI_OIDC_CLIENT_SECRET'];
const ALLOWED = ['CADDY_UI_OIDC_ALLOWED_USERS', 'CADDY_UI_OIDC_ALLOWED_GROUPS'];
const CALLBACK_PATH = '/oidc/callback';
const TIMEOUT_SECONDS = 10;

// null when OIDC isn't configured; an incomplete configuration throws, which stops startup.
export function parseOidcConfig(env, externalUrls) {
    const values = Object.fromEntries([...REQUIRED, ...ALLOWED].map(name => [name, env[name]?.trim() || '']));
    if (!Object.values(values).some(Boolean)) {
        return null;
    }
    const missing = REQUIRED.filter(name => !values[name]);
    if (missing.length) {
        throw new Error(`OIDC configuration is incomplete. Missing or empty: ${missing.join(', ')}`);
    }
    const [allowedUsers, allowedGroups] = ALLOWED.map(name => values[name].split(',').map(entry => entry.trim()).filter(Boolean));
    if (!allowedUsers.length && !allowedGroups.length) {
        throw new Error(`OIDC needs ${ALLOWED.join(' or ')}: everyone allowed gets full management access`);
    }
    if (!externalUrls.length) {
        throw new Error('OIDC needs CADDY_UI_EXTERNAL_URL, which the provider sends browsers back to');
    }
    // HTTPS authenticates the provider, which is what the ID token's claims are trusted on.
    const issuer = URL.parse(values.CADDY_UI_OIDC_ISSUER);
    if (issuer?.protocol !== 'https:') {
        throw new Error('CADDY_UI_OIDC_ISSUER must be an https URL');
    }
    return { issuer, clientId: values.CADDY_UI_OIDC_CLIENT_ID, clientSecret: values.CADDY_UI_OIDC_CLIENT_SECRET, allowedUsers, allowedGroups };
}

// The provider only decides who may sign in: a successful callback creates the
// same management session as a password. The pending sign-in is attached to the
// pre-login session, so only the browser that started it can finish it.
export function createOidcService({ config, store, sessions, externalUrls, serialize }) {
    let discovered;

    // Discovered on first use, so a provider that is down can't stop startup.
    function provider() {
        discovered ??= client.discovery(config.issuer, config.clientId, undefined, client.ClientSecretBasic(config.clientSecret), { timeout: TIMEOUT_SECONDS })
            .catch(error => {
                discovered = undefined;
                throw error;
            });
        return discovered;
    }

    const enabled = () => config !== null && store.isInitialized();

    function requireEnabled() {
        if (!enabled()) {
            throw new AppError('NOT_FOUND');
        }
    }

    function isAllowed(claims) {
        const groups = [claims.groups ?? []].flat();
        return config.allowedUsers.includes(claims.preferred_username) || groups.some(group => config.allowedGroups.includes(group));
    }

    async function redeem(pending, query) {
        const url = new URL(pending.redirectUri);
        url.search = query;
        const settings = await provider();
        const tokens = await client.authorizationCodeGrant(settings, url, {
            pkceCodeVerifier: pending.verifier, expectedState: pending.state, expectedNonce: pending.nonce, idTokenExpected: true,
        });
        const claims = tokens.claims();
        // Some providers, such as Authelia, leave names and groups out of the ID token.
        const info = settings.serverMetadata().userinfo_endpoint
            ? await client.fetchUserInfo(settings, tokens.access_token, claims.sub) : {};
        return { ...claims, ...info };
    }

    return {
        state() {
            return { oidcEnabled: enabled() };
        },
        // Returns the provider URL the browser goes to.
        async start(req, res) {
            requireEnabled();
            // Back to the address this browser uses, which is where its session cookie is.
            const { origin } = req.headers;
            if (!externalUrls.some(url => url.origin === origin)) {
                throw new AppError('EXTERNAL_URL_MISMATCH', { context: { origin: origin ?? null } });
            }
            let settings;
            try {
                settings = await provider();
            } catch (cause) {
                throw new AppError('OIDC_FAILED', { cause });
            }
            const pending = { state: client.randomState(), nonce: client.randomNonce(), verifier: client.randomPKCECodeVerifier(), redirectUri: origin + CALLBACK_PATH };
            // Asking for a scope the provider doesn't have can be refused; those send groups without it.
            const groupsScope = config.allowedGroups.length && settings.serverMetadata().scopes_supported?.includes('groups');
            const url = client.buildAuthorizationUrl(settings, {
                redirect_uri: pending.redirectUri,
                scope: groupsScope ? 'openid profile groups' : 'openid profile',
                state: pending.state,
                nonce: pending.nonce,
                code_challenge: await client.calculatePKCECodeChallenge(pending.verifier),
                code_challenge_method: 'S256',
            });
            // A new pre-login session, so the whole of its lifetime is left to sign in.
            sessions.createSession(req, res).oidcLogin = pending;
            return url.href;
        },
        // `query` is everything the provider sent back, which includes its own errors and issuer.
        async finish(req, res, query) {
            requireEnabled();
            const session = sessions.readSession(req);
            const pending = session?.oidcLogin;
            if (!pending || typeof query !== 'string') {
                throw new AppError('OIDC_FAILED', { message: 'No sign-in is pending in this browser session' });
            }
            delete session.oidcLogin;
            let claims;
            try {
                claims = await redeem(pending, query);
            } catch (cause) {
                recordAuthentication(req, 'oidc', 'failure');
                throw new AppError('OIDC_FAILED', { cause });
            }
            if (!isAllowed(claims)) {
                recordAuthentication(req, 'oidc', 'failure');
                throw new AppError('OIDC_NOT_ALLOWED');
            }
            await serialize(() => {
                // A credential change while the provider answered ended this session.
                if (sessions.readSession(req) !== session) {
                    throw new AppError('OIDC_FAILED', { message: 'The session ended during sign-in' });
                }
                const id = createHash('sha256').update(JSON.stringify([claims.iss, claims.sub])).digest('hex').slice(0, 32);
                const name = String(claims.preferred_username || claims.sub).slice(0, 128);
                sessions.createSession(req, res, 'management').actor = { type: 'user', id, name };
                recordAuthentication(req, 'oidc', 'success');
            });
        },
    };
}
