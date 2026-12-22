import { AppError } from '../AppError.js';
import { apiTokenScope } from '../apiTokenPolicy.js';
import { DEFAULT_INSTANCE_ID, getInstances } from '../instances.js';
import { sendAppError } from '../errorReporting.js';

// A federation session, approved on this backend's own page, acts for the
// administrator on one instance with the same reach as a management token.
function federationToken(session) {
    return session && { id: session.id, name: session.client, scopes: ['management'], instanceIds: [session.instanceId], federation: { client: session.client } };
}

export function createApiTokenMiddleware(service, federation) {
    return (req, res, next) => {
        if (req.headers.authorization === undefined) {
            return next();
        }
        // Proxies may forward another scheme (for example HTTP Basic). It grants
        // no API privilege here; the normal cookie/session checks still apply.
        if (typeof req.headers.authorization === 'string' && !/^Bearer(?:\s|$)/i.test(req.headers.authorization)) {
            return next();
        }
        try {
            // A supplied Bearer header constrains the request even when a
            // valid administrator cookie is also present. No credential fallback.
            const count = (req.rawHeaders || []).filter((value, i) => i % 2 === 0 && value.toLowerCase() === 'authorization').length;
            const match = typeof req.headers.authorization === 'string' && /^Bearer (cu[if]_[A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization);
            const session = count > 1 || !match || !match[1].startsWith('cuf_') ? null : federation?.verify(match[1]);
            const token = count > 1 || !match ? null
                : match[1].startsWith('cuf_') ? federationToken(session) : service.verifyApiToken(match[1]);
            if (!token) {
                throw new AppError('UNAUTHORIZED');
            }
            const scope = apiTokenScope(req.method, req.path, token.scopes);
            if (!scope || !token.scopes.includes(scope)) {
                throw new AppError('FORBIDDEN');
            }
            // Without a header, a token for one instance can only mean that
            // instance; broader tokens keep the documented `default`.
            const instanceId = req.headers['x-instance-id']
                || (token.instanceIds.length === 1 ? token.instanceIds[0] : DEFAULT_INSTANCE_ID);
            if (!token.instanceIds.includes(instanceId)) {
                throw new AppError('FORBIDDEN');
            }
            if (!getInstances().some(instance => instance.id === instanceId)) {
                throw new AppError('INSTANCE_SELECTION_INVALID');
            }
            req.apiToken = { ...token, instanceId };
            if (session) {
                federation.watch(session, res);
            }
            res.set('Cache-Control', 'no-store');
            return next();
        } catch (error) { return sendAppError(res, error); }
    };
}
