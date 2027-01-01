import { AppError } from '../AppError.js';
import { createAuthService } from '../authService.js';
import { servesOnlyHttps } from '../externalUrls.js';
import logger from '../logger.js';

let authentication;

export async function initializeAuthentication(options) {
    authentication = await createAuthService(options);
    const state = authentication.getAuthState({ headers: {} });
    if (state.setupRequired && !state.enrollmentRequired) {
        logger.warn('Administrator enrollment is open: no stored or legacy credentials exist. The first person reaching the setup page can claim administrator access. Restrict access until enrollment is complete.');
    }
    if (!servesOnlyHttps(options?.externalUrls ?? [])) {
        logger.warn('Secure session cookies are not enabled. For HTTPS deployments, set CADDY_UI_EXTERNAL_URL=https://your-public-hostname to enable them. Adding any HTTP origin disables Secure cookies for all origins. TLS setup can help you with that.');
    }
    return authentication;
}

export function getAuthentication() {
    if (!authentication) {
        throw new Error('Authentication has not been initialized');
    }
    return authentication;
}

// Requires a management session, or the API token an earlier middleware
// accepted, and attaches who is acting for history and audit records.
export function authMiddleware(req, res, next) {
    const authentication = getAuthentication();
    if (!req.apiToken) {
        authentication.requireManagement(req, res);
    }
    req.actor = authentication.getActor(req);
    next();
}

// Requires a management session for application-wide routes. API tokens and
// federation sessions are limited to the instances they name.
export function sessionMiddleware(req, res, next) {
    if (req.apiToken) {
        throw new AppError('FORBIDDEN');
    }
    authMiddleware(req, res, next);
}

// The session whose end also ends what it approves: a single sign-on one, since
// only the session is rechecked with the provider. null for the local administrator.
export function approvingSessionId(req) {
    const session = getAuthentication().sessions.readSession(req);
    return session?.actor ? session.id : null;
}

// The browser session a request belongs to. API tokens have none, so they never reach a remote.
export function browserSessionId(req) {
    return req.apiToken ? null : getAuthentication().sessions.readSession(req)?.id ?? null;
}
