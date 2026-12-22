import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import en from '../../src/frontend/src/i18n/locales/en.js';
import { useBrowserFixture } from './fixture.mjs';

const CENTRAL = 'https://central.example';
const options = { environment: { CADDY_UI_FEDERATION_CENTRALS: CENTRAL } };

// The central's own side is a later scenario: this one records where the browser
// is sent and redeems the code the way the central backend would.
async function recordCentral(context) {
    const visits = [];
    await context.route(CENTRAL + '/**', route => {
        visits.push(new URL(route.request().url()));
        return route.fulfill({ contentType: 'text/plain', body: 'central' });
    });
    return visits;
}

function request(overrides = {}) {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    return { verifier, query: new URLSearchParams({ client: CENTRAL, instance: 'default', challenge, state: 'central-state', ...overrides }) };
}

test('an administrator approves or denies a trusted central caddy/ui on this one\'s own page', { timeout: 90000 }, async t => {
    const { page, stack, context, origin } = await useBrowserFixture(t, options);
    const visits = await recordCentral(context);

    const { verifier, query } = request();
    await page.goto(`${origin}/federation/authorize?${query}`);
    await page.getByText(CENTRAL, { exact: false }).waitFor();
    await page.getByRole('button', { name: en.federation.allow, exact: true }).click();
    await page.waitForURL(CENTRAL + '/**');
    const callback = visits.at(-1);
    assert.equal(callback.pathname, '/federation/callback');
    assert.equal(callback.searchParams.get('state'), 'central-state');
    const exchanged = await fetch(stack.url + '/api/federation/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: callback.searchParams.get('code'), verifier, client: CENTRAL }) });
    assert.equal(exchanged.status, 200);
    const { token } = await exchanged.json();
    assert.equal((await fetch(stack.url + '/api/caddyfile', { headers: { Authorization: 'Bearer ' + token } })).status, 200);
    assert.ok((await stack.api('/audit')).data.events.some(event => event.action === 'federation.approve' && event.details?.client === CENTRAL));

    await page.goto(`${origin}/federation/authorize?${request().query}`);
    await page.getByRole('button', { name: en.federation.deny, exact: true }).click();
    await page.waitForURL(CENTRAL + '/**');
    assert.equal(visits.at(-1).searchParams.get('error'), 'access_denied');
    assert.equal(visits.at(-1).searchParams.get('code'), null);

    // An untrusted central gets an explanation and nothing to approve.
    await page.goto(`${origin}/federation/authorize?${request({ client: 'https://evil.example' }).query}`);
    await page.getByRole('alert').filter({ hasText: en.errors.federationClientNotAllowed }).waitFor();
    assert.equal(await page.getByRole('button', { name: en.federation.allow, exact: true }).count(), 0);
});

test('a signed-out administrator signs in on this caddy/ui first, then sees the request', { timeout: 90000 }, async t => {
    const { stack, context, origin } = await useBrowserFixture(t, options);
    const fresh = await context.browser().newContext();
    t.after(() => fresh.close());
    const page = await fresh.newPage();
    await page.goto(`${origin}/federation/authorize?${request().query}`);
    await page.getByLabel(en.login.username, { exact: true }).fill(stack.credentials.username);
    await page.getByLabel(en.login.password, { exact: true }).fill(stack.credentials.password);
    await page.getByRole('button', { name: en.login.signIn, exact: true }).click();
    await page.getByRole('button', { name: en.federation.allow, exact: true }).waitFor();
    assert.match(page.url(), /\/federation\/authorize\?/);
});
