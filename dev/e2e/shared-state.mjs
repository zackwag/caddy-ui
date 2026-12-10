import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useBrowserFixture } from './fixture.mjs';

// The poll interval in src/frontend/src/hooks/usePoll.js
const STATUS_INTERVAL_MS = 15000;

test('instance status is polled once for the sidebar and the Instances page, and stops after signing out', { timeout: 60000 }, async t => {
    const { page, origin, waitForView } = await useBrowserFixture(t);
    const polls = [];
    page.on('request', request => {
        if (new URL(request.url()).pathname === '/api/instances/status') {
            polls.push(request.url());
        }
    });
    // Requests started by one poll tick or navigation have all been sent once
    // the page has been idle for a moment.
    const settle = () => page.waitForTimeout(750);
    const count = async action => {
        const before = polls.length;
        await action();
        await settle();
        return polls.length - before;
    };

    await page.clock.install();
    const initial = page.waitForResponse(response => new URL(response.url()).pathname === '/api/instances/status');
    await page.goto(origin + '/dashboard', { waitUntil: 'domcontentloaded' });
    await waitForView('.shell');
    await initial;
    await settle();

    assert.equal(await count(() => page.clock.runFor(STATUS_INTERVAL_MS)), 1, 'one poll per interval on the Dashboard');
    assert.equal(await count(async () => {
        await page.locator('.nav .nav-item').filter({ hasText: /^Instances$/ }).click();
        await page.locator('.content .card .badge-muted').first().waitFor();
    }), 0, 'opening the Instances page reuses the shell observation');
    assert.equal(await count(() => page.clock.runFor(STATUS_INTERVAL_MS)), 1, 'one poll per interval with the sidebar and the Instances page both showing status');

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByLabel('Username', { exact: true }).waitFor();
    assert.equal(await count(() => page.clock.runFor(STATUS_INTERVAL_MS * 2)), 0, 'no polling after signing out');
});
