import assert from 'node:assert/strict';
import { networkInterfaces } from 'node:os';
import { test } from 'node:test';
import en from '../../src/frontend/src/i18n/locales/en.js';
import { useTestStack, waitForContainerNetwork } from '../integration/stack.mjs';
import { useBrowserFixture } from './fixture.mjs';

// The central backend refuses loopback destinations.
function privateAddress() {
    const address = Object.values(networkInterfaces()).flat().find(entry => entry.family === 'IPv4' && !entry.internal)?.address;
    assert.ok(address, 'Federation tests need a non-loopback IPv4 address');
    return address;
}

test('a browser signs in to a remote instance on the remote caddy/ui and comes back to manage it', { timeout: 150000 }, async t => {
    const { page, stack: central, context, origin, waitForView } = await useBrowserFixture(t);
    const remote = await useTestStack(t, { environment: { CADDY_UI_FEDERATION_CENTRALS: origin } });
    // Chromium is already running, and a new container network aborts its requests until it settles.
    await waitForContainerNetwork(remote.instances.get('alpha').instance.containerName, { signal: t.signal });
    const file = (await remote.api('/caddyfile')).data;
    assert.equal((await remote.api('/caddyfile?fmt=false&sort=false', { method: 'PUT', body: file.replace('test instance: alpha', 'test instance: remote-marker'), plain: true })).status, 200);
    const backendUrl = remote.url.replace('127.0.0.1', privateAddress());
    const enrolled = await central.api('/instances', { method: 'POST', body: { name: 'Remote', backendUrl, remoteInstanceId: 'default' } });
    assert.equal(enrolled.status, 201, JSON.stringify(enrolled.data));

    // The approval page has its own scenario. Here the administrator answers at once,
    // with a real code from the remote backend.
    let deny = true;
    const visits = [];
    await context.route(url => url.href.startsWith(backendUrl + '/federation/authorize'), async route => {
        const query = new URL(route.request().url()).searchParams;
        visits.push(query);
        const answer = new URLSearchParams({ state: query.get('state') });
        if (deny) {
            answer.set('error', 'access_denied');
        } else {
            const approved = await remote.api('/federation/codes', { method: 'POST', body: { client: query.get('client'), instance: query.get('instance'), challenge: query.get('challenge') } });
            answer.set('code', approved.data.code);
        }
        await route.fulfill({ status: 302, headers: { Location: `${query.get('client')}/federation/callback?${answer}` } });
    });

    // A remote instance shows a sign-in in place of its views.
    await page.evaluate(id => localStorage.setItem('caddy_ui_instance', id), enrolled.data.id);
    await page.goto(origin + '/caddyfile', { waitUntil: 'domcontentloaded' });
    await page.getByText(en.federation.signInPrompt.replace('{{name}}', 'Remote').replace('{{url}}', backendUrl), { exact: true }).waitFor();
    await page.getByRole('button', { name: en.federation.signIn, exact: true }).click();
    // Each wait after the browser comes back reports what the page shows instead.
    await waitForView(`[role=alert]:has-text(${JSON.stringify(en.federation.denied)})`);
    assert.equal(visits.at(-1).get('client'), origin);
    await page.getByRole('button', { name: en.federation.backToInstances, exact: true }).click();
    await page.waitForURL(origin + '/instances');

    deny = false;
    await page.locator('.card', { hasText: backendUrl }).getByRole('button', { name: en.federation.signIn, exact: true }).click();
    await page.waitForURL(origin + '/dashboard');
    // Within the page the callback loaded: another full reload is slow on a busy runner.
    await page.locator('.nav-item', { hasText: en.sidebar.nav.caddyfile }).click();
    await waitForView('.cm-content:has-text("remote-marker")');
    assert.equal(visits.length, 2);
});
