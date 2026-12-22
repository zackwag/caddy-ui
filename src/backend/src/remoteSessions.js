import { createHash, randomBytes } from 'node:crypto';
import { AppError } from './AppError.js';
import { federationFetch } from './federationTransport.js';
import { DEFAULT_INSTANCE_ID } from './instances.js';
import logger from './logger.js';

const PENDING_MS = 5 * 60 * 1000;
const REVOKE_TIMEOUT_MS = 3000;

// Which instance on its remote a remote instance stands for.
const remoteIdOf = instance => instance.remoteInstanceId || DEFAULT_INSTANCE_ID;

// The central side of federation. Each browser session here signs in to each
// remote itself, and keeps what it gets only as long as it lasts: process-local,
// so a restart signs every browser out of its remotes too.
export function createRemoteSessions({ now = Date.now, fetch = federationFetch, pendingLimit = 256 } = {}) {
    const pending = new Map();
    const links = new Map();

    function revokeRemotely(link) {
        fetch(link.backendUrl, '/federation/sessions/current', { method: 'DELETE', token: link.token, signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS) })
            .catch(error => logger.warn(`Could not end a remote session at ${link.backendUrl}: ${error.message}`));
    }

    // Only for the remote it was issued by: an instance repointed since then
    // must not send it to its new backend URL.
    function tokenFor(sessionId, instance) {
        const link = links.get(sessionId)?.get(instance.id);
        if (!link) {
            return null;
        }
        const moved = link.backendUrl !== instance.backendUrl || link.remoteInstanceId !== remoteIdOf(instance);
        if (moved || link.expires <= now()) {
            links.get(sessionId).delete(instance.id);
            if (moved) {
                revokeRemotely(link);
            }
            return null;
        }
        return link.token;
    }

    return {
        // Starts a sign-in: the browser goes to the returned URL, on the remote's own caddy/ui.
        start({ sessionId, instance, client }) {
            for (const [state, entry] of pending) {
                if (entry.expires <= now()) {
                    pending.delete(state);
                }
            }
            if (pending.size >= pendingLimit) {
                pending.delete(pending.keys().next().value);
            }
            const state = randomBytes(32).toString('base64url');
            const verifier = randomBytes(32).toString('base64url');
            const remoteInstanceId = remoteIdOf(instance);
            pending.set(state, { sessionId, instanceId: instance.id, backendUrl: instance.backendUrl, remoteInstanceId, client, verifier, expires: now() + PENDING_MS });
            const query = new URLSearchParams({ client, instance: remoteInstanceId, challenge: createHash('sha256').update(verifier).digest('base64url'), state });
            return `${instance.backendUrl}/federation/authorize?${query}`;
        },

        // Finishes it with the code the browser brought back. Only the session
        // that started a sign-in can finish it, once, within five minutes.
        async finish({ sessionId, state, code }) {
            const entry = typeof state === 'string' ? pending.get(state) : undefined;
            pending.delete(state);
            if (!entry || entry.sessionId !== sessionId || entry.expires <= now() || typeof code !== 'string') {
                throw new AppError('FEDERATION_CODE_INVALID');
            }
            const response = await fetch(entry.backendUrl, '/federation/sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code, verifier: entry.verifier, client: entry.client }),
            });
            const session = response.ok ? await response.json() : null;
            if (!session || typeof session.token !== 'string' || session.instanceId !== entry.remoteInstanceId) {
                throw new AppError('FEDERATION_CODE_INVALID', { context: { status: response.status } });
            }
            if (!links.has(sessionId)) {
                links.set(sessionId, new Map());
            }
            const previous = links.get(sessionId).get(entry.instanceId);
            if (previous) {
                revokeRemotely(previous);
            }
            links.get(sessionId).set(entry.instanceId, { token: session.token, backendUrl: entry.backendUrl, remoteInstanceId: entry.remoteInstanceId, expires: Date.parse(session.expiresAt) });
            return entry.instanceId;
        },

        // A request to the instance on its remote, as this browser session signed
        // in there. Throws REMOTE_SIGN_IN_REQUIRED when it hasn't, or no longer is.
        async request(sessionId, instance, path, options) {
            const token = tokenFor(sessionId, instance);
            const signInRequired = cause => new AppError('REMOTE_SIGN_IN_REQUIRED', { cause, context: { instanceId: instance.id } });
            if (!token) {
                throw signInRequired();
            }
            try {
                return await fetch(instance.backendUrl, path, { ...options, token, remoteInstanceId: remoteIdOf(instance) });
            } catch (error) {
                // The remote ended the session: it expired, or was revoked there.
                if (error.code === 'REMOTE_AUTH_FAILED' && error.context.status === 401) {
                    links.get(sessionId)?.delete(instance.id);
                    throw signInRequired(error);
                }
                throw error;
            }
        },

        // This browser session ended: sign-out, expiry or a credential change here.
        endSession(sessionId) {
            for (const link of links.get(sessionId)?.values() ?? []) {
                revokeRemotely(link);
            }
            links.delete(sessionId);
            for (const [state, entry] of pending) {
                if (entry.sessionId === sessionId) {
                    pending.delete(state);
                }
            }
        },

        forgetInstance(instanceId) {
            for (const instances of links.values()) {
                const link = instances.get(instanceId);
                if (link) {
                    revokeRemotely(link);
                    instances.delete(instanceId);
                }
            }
        },
    };
}

export const remoteSessions = createRemoteSessions();
