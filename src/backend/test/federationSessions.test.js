import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { createFederationSessions, FEDERATION_SESSION_MS, parseFederationCentrals } from '../src/federationSessions.js';

const CENTRAL = 'https://central.example';
const pkce = () => {
    const verifier = randomBytes(32).toString('base64url');
    return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

describe('federation sessions', () => {
    it('reads trusted centrals as bare origins and refuses anything else', () => {
        expect(parseFederationCentrals('')).toEqual([]);
        expect(parseFederationCentrals(' https://a.example , http://b.example:8080/ ')).toEqual(['https://a.example', 'http://b.example:8080']);
        for (const value of ['https://a.example/path', 'ftp://a.example', 'https://user:pass@a.example', 'https://a.example/?x=1', 'not a url']) {
            expect(() => parseFederationCentrals(value), value).toThrow();
        }
    });

    it('issues codes only to a trusted central with a well-formed challenge', () => {
        const federation = createFederationSessions({ centrals: [CENTRAL] });
        const { challenge } = pkce();
        expect(federation.issueCode({ client: 'https://evil.example', instanceId: 'default', challenge })).toBeNull();
        expect(federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge: 'short' })).toBeNull();
        expect(federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge })).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('redeems a code once, for the central holding the verifier', () => {
        let clock = 1_000_000;
        const federation = createFederationSessions({ centrals: [CENTRAL], now: () => clock });
        const { verifier, challenge } = pkce();
        const code = federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge });
        const session = federation.redeemCode({ code, verifier, client: CENTRAL });
        expect(session).toEqual({ token: expect.stringMatching(/^cuf_[A-Za-z0-9_-]{43}$/), instanceId: 'default', expiresAt: new Date(clock + FEDERATION_SESSION_MS).toISOString() });
        expect(federation.redeemCode({ code, verifier, client: CENTRAL })).toBeNull();
        expect(federation.verify(session.token)).toMatchObject({ client: CENTRAL, instanceId: 'default' });
        clock += FEDERATION_SESSION_MS;
        expect(federation.verify(session.token)).toBeNull();
    });

    it('uses up a code on a wrong verifier, wrong client or after a minute', () => {
        let clock = 0;
        const federation = createFederationSessions({ centrals: [CENTRAL, 'https://other.example'], now: () => clock });
        const { verifier, challenge } = pkce();
        const wrongVerifier = federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge });
        expect(federation.redeemCode({ code: wrongVerifier, verifier: pkce().verifier, client: CENTRAL })).toBeNull();
        expect(federation.redeemCode({ code: wrongVerifier, verifier, client: CENTRAL })).toBeNull();
        const wrongClient = federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge });
        expect(federation.redeemCode({ code: wrongClient, verifier, client: 'https://other.example' })).toBeNull();
        expect(federation.redeemCode({ code: wrongClient, verifier, client: CENTRAL })).toBeNull();
        const late = federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge });
        clock += 60_000;
        expect(federation.redeemCode({ code: late, verifier, client: CENTRAL })).toBeNull();
    });

    it('revokes one session, or every code and session', () => {
        const federation = createFederationSessions({ centrals: [CENTRAL] });
        const sign = () => {
            const { verifier, challenge } = pkce();
            return federation.redeemCode({ code: federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge }), verifier, client: CENTRAL }).token;
        };
        const [first, second] = [sign(), sign()];
        expect(federation.revoke(first)).toBe(true);
        expect(federation.verify(first)).toBeNull();
        expect(federation.verify(second)).not.toBeNull();
        const { verifier, challenge } = pkce();
        const pending = federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge });
        federation.revokeAll();
        expect(federation.verify(second)).toBeNull();
        expect(federation.redeemCode({ code: pending, verifier, client: CENTRAL })).toBeNull();
    });

    it('ends a session\'s open responses when it expires', () => {
        vi.useFakeTimers();
        try {
            const federation = createFederationSessions({ centrals: [CENTRAL] });
            const { verifier, challenge } = pkce();
            const { token } = federation.redeemCode({ code: federation.issueCode({ client: CENTRAL, instanceId: 'default', challenge }), verifier, client: CENTRAL });
            const response = Object.assign(new EventEmitter(), { end: vi.fn() });
            federation.watch(federation.verify(token), response);
            vi.advanceTimersByTime(FEDERATION_SESSION_MS - 1);
            expect(response.end).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(response.end).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });
});
