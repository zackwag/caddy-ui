import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { endConnections, watchConnection } from './sessionConnections.js';

// A central caddy/ui reaches this backend's instances only through sessions an
// administrator approves here, signed in on this backend's own page. Codes and
// sessions are process-local, like browser sessions: a restart ends them all.
const CODE_MS = 60_000;
export const FEDERATION_SESSION_MS = 8 * 60 * 60 * 1000;
const TOKEN = /^cuf_[A-Za-z0-9_-]{43}$/;
const VALUE = /^[A-Za-z0-9_-]{43}$/;
const digest = value => createHash('sha256').update(value).digest();
const hex = value => digest(value).toString('hex');

// The central caddy/ui origins this backend trusts, from a comma-separated
// CADDY_UI_FEDERATION_CENTRALS. Empty, the default, turns federation off.
export function parseFederationCentrals(value = '') {
    return value.split(',').map(entry => entry.trim()).filter(Boolean).map(entry => {
        const url = new URL(entry);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
            throw new Error(`CADDY_UI_FEDERATION_CENTRALS entries must be bare http(s) origins: ${entry}`);
        }
        return url.origin;
    });
}

export function createFederationSessions({ centrals = [], now = Date.now, limit = 256 } = {}) {
    const codes = new Map();
    const sessions = new Map();

    function sweep() {
        for (const store of [codes, sessions]) {
            for (const [key, value] of store) {
                if (value.expires <= now()) {
                    store.delete(key);
                }
            }
        }
    }

    return {
        allows(client) {
            return centrals.includes(client);
        },
        // `challenge` is the central's PKCE S256 challenge: only the central that
        // holds its verifier can redeem the code, wherever the code itself travels.
        issueCode({ client, instanceId, challenge, approvedBy = null }) {
            if (!this.allows(client) || !VALUE.test(challenge ?? '') || typeof instanceId !== 'string') {
                return null;
            }
            sweep();
            if (codes.size >= limit) {
                return null;
            }
            const code = randomBytes(32).toString('base64url');
            codes.set(hex(code), { client, instanceId, challenge, approvedBy, expires: now() + CODE_MS });
            return code;
        },
        // One attempt per code: a wrong verifier or client still uses it up.
        redeemCode({ code, verifier, client }) {
            if (typeof code !== 'string' || !VALUE.test(code) || typeof verifier !== 'string' || !VALUE.test(verifier)) {
                return null;
            }
            const key = hex(code);
            const entry = codes.get(key);
            codes.delete(key);
            if (!entry || entry.expires <= now() || entry.client !== client
                || !timingSafeEqual(Buffer.from(digest(verifier).toString('base64url')), Buffer.from(entry.challenge))) {
                return null;
            }
            sweep();
            if (sessions.size >= limit) {
                return null;
            }
            const token = 'cuf_' + randomBytes(32).toString('base64url');
            const session = { id: hex(token).slice(0, 32), client, instanceId: entry.instanceId, approvedBy: entry.approvedBy, expires: now() + FEDERATION_SESSION_MS, connections: new Set() };
            sessions.set(hex(token), session);
            return { token, instanceId: session.instanceId, expiresAt: new Date(session.expires).toISOString() };
        },
        verify(token) {
            if (typeof token !== 'string' || !TOKEN.test(token)) {
                return null;
            }
            const session = sessions.get(hex(token));
            if (!session || session.expires <= now()) {
                return null;
            }
            return session;
        },
        watch(session, res) {
            watchConnection(session, res, now);
        },
        // `except` is the response reporting the revocation.
        revoke(token, except) {
            if (typeof token !== 'string') {
                return false;
            }
            const session = sessions.get(hex(token));
            if (!session) {
                return false;
            }
            sessions.delete(hex(token));
            endConnections(session, except);
            return true;
        },
        // The single sign-on session that approved these ended.
        revokeApprovedBy(sessionId) {
            for (const [key, code] of codes) {
                if (code.approvedBy === sessionId) {
                    codes.delete(key);
                }
            }
            for (const [key, session] of sessions) {
                if (session.approvedBy === sessionId) {
                    sessions.delete(key);
                    endConnections(session);
                }
            }
        },
        // Changing how the administrator signs in ends what earlier sign-ins approved.
        revokeAll() {
            for (const session of sessions.values()) {
                endConnections(session);
            }
            codes.clear();
            sessions.clear();
        },
    };
}
