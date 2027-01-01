import { describe, expect, it } from 'vitest';
import { collectManagedDomains, isManagedDomain, isOnDemand, markSuperseded } from '../src/certificates.js';

const site = (...hosts) => ({ match: [{ host: hosts }], handle: [] });

describe('collectManagedDomains', () => {
    it('includes hosts managed implicitly by automatic HTTPS', () => {
        // What `caddy adapt` produces for plain sites: no apps.tls at all
        const servers = { srv0: { listen: [':443'], routes: [site('a.example.com'), site('B.example.com')] } };
        expect(collectManagedDomains(null, servers)).toEqual(new Set(['a.example.com', 'b.example.com']));
    });

    it('includes hosts when local_certs adds a policy without subjects', () => {
        const tlsApp = { automation: { policies: [{ issuers: [{ module: 'internal' }] }] } };
        const servers = { srv0: { listen: [':443'], routes: [site('app.internal')] } };
        expect(collectManagedDomains(tlsApp, servers)).toEqual(new Set(['app.internal']));
    });

    it('includes automation policy subjects', () => {
        const tlsApp = { automation: { policies: [{ subjects: ['*.example.com'] }] } };
        expect(collectManagedDomains(tlsApp, {})).toEqual(new Set(['*.example.com']));
    });

    it('skips servers without automatic HTTPS', () => {
        const servers = {
            disabled: { listen: [':443'], automatic_https: { disable: true }, routes: [site('a.example.com')] },
            noCerts: { listen: [':443'], automatic_https: { disable_certificates: true }, routes: [site('b.example.com')] },
            httpOnly: { listen: [':80'], routes: [site('c.example.com')] },
        };
        expect(collectManagedDomains(null, servers).size).toBe(0);
    });

    it('skips excluded hosts and placeholders', () => {
        const servers = {
            srv0: {
                listen: [':443'],
                automatic_https: { skip: ['a.example.com'], skip_certificates: ['b.example.com'] },
                routes: [site('a.example.com', 'b.example.com', '{env.HOST}', 'c.example.com')],
            },
        };
        expect(collectManagedDomains(null, servers)).toEqual(new Set(['c.example.com']));
    });
});

describe('isManagedDomain', () => {
    it('maps wildcard cert directories back to the wildcard name', () => {
        const managed = new Set(['*.example.com']);
        expect(isManagedDomain('wildcard_.example.com', managed)).toBe(true);
        expect(isManagedDomain('a.example.com', managed)).toBe(false);
    });
});

describe('isOnDemand', () => {
    const tlsApp = (...policies) => ({ automation: { policies } });

    it('follows the policy that covers the name', () => {
        const app = tlsApp({ subjects: ['A.example.com', '*.demand.example.com'], on_demand: true }, { subjects: ['b.example.com'] });
        expect(isOnDemand('a.example.com', app)).toBe(true);
        expect(isOnDemand('x.demand.example.com', app)).toBe(true);
        expect(isOnDemand('wildcard_.demand.example.com', app)).toBe(true);
        expect(isOnDemand('b.example.com', app)).toBe(false);
        expect(isOnDemand('x.y.demand.example.com', app)).toBe(false);
    });

    it('takes the first match, where a policy without subjects covers every name', () => {
        const app = tlsApp({ subjects: ['a.example.com'] }, { on_demand: true });
        expect(isOnDemand('a.example.com', app)).toBe(false);
        expect(isOnDemand('b.example.com', app)).toBe(true);
    });

    it('is false without automation policies', () => {
        expect(isOnDemand('a.example.com', null)).toBe(false);
    });
});

describe('markSuperseded', () => {
    const LETS_ENCRYPT = 'acme-v02.api.letsencrypt.org-directory';
    const ZEROSSL = 'acme.zerossl.com-v2-dv90';
    const STAGING = 'acme-staging-v02.api.letsencrypt.org-directory';
    const cert = (issuerDir, status, domain = 'a.example.com') => ({ domain, issuerDir, status, isInternal: issuerDir === 'local' });
    const statuses = (...certs) => {
        markSuperseded(certs);
        return certs.map(c => c.status);
    };

    it.each(['expired', 'expiring'])('supersedes an %s certificate another issuer replaced', status => {
        expect(statuses(cert(LETS_ENCRYPT, status), cert(ZEROSSL, 'valid'))).toEqual(['superseded', 'valid']);
    });

    it('keeps a lapsing certificate nothing valid replaces', () => {
        expect(statuses(cert(LETS_ENCRYPT, 'expired'), cert(ZEROSSL, 'expiring'))).toEqual(['expired', 'expiring']);
        expect(statuses(cert(LETS_ENCRYPT, 'expired'), cert(ZEROSSL, 'valid', 'b.example.com'))).toEqual(['expired', 'valid']);
        expect(statuses(cert(LETS_ENCRYPT, 'expiring'), cert(STAGING, 'valid'))).toEqual(['expiring', 'valid']);
    });

    it('keeps both certificates while both are valid', () => {
        expect(statuses(cert(LETS_ENCRYPT, 'valid'), cert(ZEROSSL, 'valid'))).toEqual(['valid', 'valid']);
    });

    it('supersedes an internal certificate once the domain has an ACME one', () => {
        expect(statuses(cert('local', 'valid'), cert(LETS_ENCRYPT, 'expired'))).toEqual(['superseded', 'expired']);
    });
});
