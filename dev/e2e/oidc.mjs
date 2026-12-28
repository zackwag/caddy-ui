import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import en from '../../src/frontend/src/i18n/locales/en.js';
import { FixtureScope } from '../integration/lifecycle.mjs';
import { serveLoopback } from '../integration/stack.mjs';
import { apiSignIn, selfSignedCertificate, useAuthBrowserFixture } from './fixture.mjs';

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

test('an allowed user signs in through the provider and returns to the page they opened', { timeout: 90000 }, async t => {
    const scope = new FixtureScope(t.signal);
    t.after(() => scope.close());
    const directory = await scope.acquire(() => mkdtemp(join(tmpdir(), 'caddy-oidc-')), value => rm(value, { recursive: true, force: true }));
    const { tls } = await selfSignedCertificate(directory);
    let issuer;
    let nonce;
    let user = 'mallory';
    const provider = await serveLoopback(scope, (req, res) => {
        const now = Math.floor(Date.now() / 1000);
        const answers = {
            '/.well-known/openid-configuration': () => ({ issuer, authorization_endpoint: issuer + '/authorize', token_endpoint: issuer + '/token', userinfo_endpoint: issuer + '/userinfo', jwks_uri: issuer + '/jwks' }),
            '/token': () => ({ access_token: 'access', token_type: 'Bearer', id_token: `${encode({ alg: 'RS256' })}.${encode({ iss: issuer, aud: 'caddy', sub: user, iat: now, exp: now + 60, nonce })}.${encode('signature')}` }),
            '/userinfo': () => ({ sub: user, preferred_username: user }),
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(answers[req.url]()));
    }, tls);
    issuer = `https://localhost:${provider.address().port}`;

    const { page, context, origin } = await useAuthBrowserFixture(t, { environment: {
        NODE_EXTRA_CA_CERTS: join(directory, 'cert.pem'), CADDY_UI_OIDC_ISSUER: issuer, CADDY_UI_OIDC_CLIENT_ID: 'caddy',
        CADDY_UI_OIDC_CLIENT_SECRET: 'secret', CADDY_UI_OIDC_ALLOWED_USERS: 'alice',
    } });
    const ssoButton = page.getByRole('button', { name: en.login.oidcSignIn, exact: true });
    await page.getByRole('button', { name: en.login.completeSetup }).waitFor();
    assert.equal(await ssoButton.count(), 0, 'not offered before the administrator exists');
    await apiSignIn(context, origin, { username: 'administrator', password: 'a long enough password' }, { enroll: true });
    await context.clearCookies();

    // The provider's own page: it sends the browser back from another site.
    await context.route(url => url.href.startsWith(issuer + '/authorize'), route => {
        const query = new URL(route.request().url()).searchParams;
        nonce = query.get('nonce');
        const answer = new URLSearchParams({ code: 'code', state: query.get('state') });
        return route.fulfill({ contentType: 'text/html', body: `<script>location.href = ${JSON.stringify(`${query.get('redirect_uri')}?${answer}`)}</script>` });
    });

    await page.goto(origin + '/notifications?from=link');
    await ssoButton.click();
    await page.getByRole('alert').getByText(en.errors.oidcNotAllowed, { exact: true }).waitFor();
    await page.getByRole('button', { name: en.login.backToLogin, exact: true }).click();
    await ssoButton.waitFor();

    user = 'alice';
    await ssoButton.click();
    await page.locator('.shell').waitFor();
    await page.waitForURL(origin + '/notifications?from=link');
});
