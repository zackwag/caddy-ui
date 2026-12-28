import { Router } from 'express';
import { AppError } from '../AppError.js';
import { audited } from '../auditLog.js';
import { FEDERATION_SESSION_MS } from '../federationSessions.js';
import { findInstance, isRemoteInstance } from '../instances.js';
import { approvingSessionId, browserSessionId } from '../middleware/auth.js';

// What a central caddy/ui is asking for, checked before the administrator sees it.
function requestedAccess(federation, { client, instance }) {
    if (typeof client !== 'string' || !federation.allows(client)) {
        throw new AppError('FEDERATION_CLIENT_NOT_ALLOWED', { context: { client: typeof client === 'string' ? client.slice(0, 200) : null } });
    }
    const target = findInstance(instance);
    if (!target || isRemoteInstance(target)) {
        throw new AppError('INSTANCE_SELECTION_INVALID', { context: { instanceId: instance } });
    }
    return { client, instance: { id: target.id, name: target.name } };
}

// The origin this browser reached us at, where the remote sends it back. Browsers
// send Origin on every POST, and the remote checks it against its own allowlist.
function browserOrigin(req) {
    const origin = req.get('origin');
    try {
        if (origin && new URL(origin).origin === origin) {
            return origin;
        }
    } catch {
        // Falls through to the refusal below.
    }
    throw new AppError('VALIDATION_FAILED', { context: { field: 'origin' } });
}

// Session only (mounted behind sessionMiddleware): both sides are the administrator's call.
// `federation` is this backend as a remote, `remotes` this backend as a central.
export function createFederationRouter(federation, remotes) {
    const router = Router();

    // POST /api/federation/authorize -- start signing this browser session in to a remote instance
    router.post('/authorize', (req, res) => {
        const instance = findInstance(req.body?.instance);
        if (!instance || !isRemoteInstance(instance)) {
            throw new AppError('INSTANCE_SELECTION_INVALID', { context: { instanceId: req.body?.instance } });
        }
        res.json({ url: remotes.start({ sessionId: browserSessionId(req), instance, client: browserOrigin(req) }) });
    });

    // POST /api/federation/callback -- finish it with the code the remote sent the browser back with
    router.post('/callback', async (req, res) => {
        const { state, code } = req.body ?? {};
        res.json({ instanceId: await remotes.finish({ sessionId: browserSessionId(req), state, code }) });
    });

    // GET /api/federation/request?client=&instance= -- what the approval page shows
    router.get('/request', (req, res) => {
        res.json({ ...requestedAccess(federation, req.query), hours: FEDERATION_SESSION_MS / 3_600_000 });
    });

    // POST /api/federation/codes -- the administrator approves; the browser carries the code back
    router.post('/codes', async (req, res) => {
        const { client, instance } = requestedAccess(federation, req.body ?? {});
        const code = await audited(req, { action: 'federation.approve', instanceId: instance.id, instanceName: instance.name, details: { client } },
            async () => {
                const issued = federation.issueCode({ client, instanceId: instance.id, challenge: req.body.challenge, approvedBy: approvingSessionId(req) });
                if (!issued) {
                    throw new AppError('VALIDATION_FAILED', { context: { field: 'challenge' } });
                }
                return issued;
            });
        res.json({ code });
    });

    return router;
}

// POST /api/federation/sessions -- the central backend redeems a code with its
// PKCE verifier. Public and cookie-free, so it's mounted before CSRF checks.
export function exchangeFederationCode(federation) {
    return (req, res) => {
        const { code, verifier, client } = req.body ?? {};
        const session = federation.redeemCode({ code, verifier, client });
        if (!session) {
            throw new AppError('FEDERATION_CODE_INVALID');
        }
        res.set('Cache-Control', 'no-store');
        res.json(session);
    };
}

// DELETE /api/federation/sessions/current -- a central backend ends the session it holds.
export function revokeFederationSession(federation) {
    return (req, res) => {
        if (!req.apiToken?.federation) {
            throw new AppError('UNAUTHORIZED');
        }
        federation.revoke(req.headers.authorization.slice('Bearer '.length), res);
        res.json({ ok: true });
    };
}
