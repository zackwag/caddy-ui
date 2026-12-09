import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { useAuthBrowserFixture } from './fixture.mjs';

test('a message override is previewed, validated, saved and reset without sending anything', { timeout: 60000 }, async t => {
    const f = await useAuthBrowserFixture(t);
    const { page, origin } = f;
    const sends = [];
    page.on('request', request => {
        if (request.url().includes('/api/notifications/test')) {
            sends.push(request.url());
        }
    });
    const password = randomBytes(24).toString('base64url');
    await page.getByLabel('Username', { exact: true }).fill('administrator');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByLabel('Confirm password').fill(password);
    await page.getByRole('button', { name: 'Complete setup' }).click();
    await page.getByLabel('I have saved my recovery key').check();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.locator('.shell').waitFor();
    await page.goto(origin + '/notifications', { waitUntil: 'domcontentloaded' });

    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'Upstream offline', exact: true }) });
    await row.getByText('Default', { exact: true }).waitFor();
    const overrides = async () => JSON.parse(await readFile(f.env.NOTIFICATIONS_CONFIG_PATH, 'utf8')).overrides;
    const save = async () => {
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await page.getByText('Notification settings saved', { exact: true }).last().waitFor();
    };

    await row.getByRole('button', { name: 'Edit', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit message: Upstream offline' });
    const apply = dialog.getByRole('button', { name: 'Apply', exact: true });
    await dialog.getByText('[Alpha] app.example.com (10.0.0.5:8080) is unreachable', { exact: true }).waitFor();

    await dialog.getByLabel('Message', { exact: true }).fill('{label} down ({rotue})');
    await dialog.getByText('Not available for this notification: rotue', { exact: true }).waitFor();
    assert(await apply.isDisabled());

    await dialog.getByLabel('Message', { exact: true }).fill('{label} down');
    await dialog.getByText('app.example.com (10.0.0.5:8080) down', { exact: true }).waitFor();
    await dialog.getByText('Default: {instancePrefix}{label} is unreachable', { exact: true }).waitFor();
    await apply.click();
    await row.getByText('Customized', { exact: true }).waitFor();
    await save();
    assert.deepEqual(await overrides(), { 'upstream.offline': { message: '{label} down' } });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await row.getByText('Customized', { exact: true }).waitFor();
    // The whole row opens the editor, for narrow screens where Edit scrolls out of view
    await row.getByRole('cell', { name: 'Upstream offline', exact: true }).click();
    assert.equal(await dialog.getByLabel('Message', { exact: true }).inputValue(), '{label} down');
    await dialog.getByRole('button', { name: 'Reset to default', exact: true }).click();
    await dialog.getByText('[Alpha] app.example.com (10.0.0.5:8080) is unreachable', { exact: true }).waitFor();
    await apply.click();
    await row.getByText('Default', { exact: true }).waitFor();
    await save();
    assert.deepEqual(await overrides(), {});
    assert.deepEqual(sends, []);
});
