// The TLS page's certificate list: an issuer filters it, on top of the status
// filter, a domain opens that certificate's details, and time left switches to
// hours within a day of expiry.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import test from 'node:test';
import { apiSignIn, useAuthBrowserFixture } from './fixture.mjs';

const certificate = (domain, issuerName, status = 'valid') => ({
    domain, issuer: issuerName ? 'acme' : 'internal', issuerDir: issuerName ? `acme-${issuerName}` : 'local', issuerName: issuerName ?? 'Caddy Local Authority',
    validFrom: 'Nov 25 00:00:00 2026 GMT', validTo: 'Feb 23 23:59:59 2027 GMT', daysRemaining: status === 'expired' ? -7 : 53,
    isManaged: true, isInternal: !issuerName, status, deletable: false,
    issuerDetail: `C=US, O=${issuerName}, CN=Example CA 1`, names: [domain, `www.${domain}`], serialNumber: '0123456789ABCDEF', fingerprint: Array(32).fill('AB').join(':'),
});
const CERTIFICATES = [
    certificate('a.example.com', "Let's Encrypt"),
    certificate('b.example.com', "Let's Encrypt", 'expired'),
    certificate('c.example.com', 'ZeroSSL'),
    certificate('d.internal', null),
];

async function openTls(t, certificates) {
    const f = await useAuthBrowserFixture(t);
    const { page } = f;
    await writeFile(f.env.INSTANCES_PATH, JSON.stringify([{ id: 'default', name: 'Local', adminUrl: 'http://127.0.0.1:9', containerName: '' }]));
    await f.restart();
    await apiSignIn(f.context, f.origin, { username: 'administrator', password: randomBytes(24).toString('base64url') }, { enroll: true });
    await page.route('**/api/tls', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(certificates) }));
    await page.goto(f.origin + '/tls');
    await page.locator('tbody tr').first().waitFor();
    return page;
}

test('an issuer filters the certificate list and can be cleared when nothing matches', { timeout: 90000 }, async t => {
    const page = await openTls(t, CERTIFICATES);
    const domains = () => page.locator('tbody tr td:first-child').allTextContents();
    const issuer = name => page.locator('tbody').getByRole('button', { name, exact: true });
    const clear = page.locator('.card-header').getByRole('button', { name: 'ZeroSSL', exact: true });

    await issuer("Let's Encrypt").first().click();
    assert.deepEqual(await domains(), ['a.example.com', 'b.example.com']);
    await issuer("Let's Encrypt").first().click();
    assert.equal((await domains()).length, CERTIFICATES.length);

    await issuer('Internal').click();
    assert.deepEqual(await domains(), ['d.internal']);
    await issuer('Internal').click();

    await issuer('ZeroSSL').click();
    assert.deepEqual(await domains(), ['c.example.com']);
    await page.locator('.card-clickable', { hasText: 'Needs renewal' }).click();
    await page.getByText('No certificates in this category').waitFor();
    await clear.click();
    assert.deepEqual(await domains(), ['b.example.com']);
});

test("a domain opens its certificate's details", { timeout: 90000 }, async t => {
    // The last one is from a remote instance whose version sends no details
    const { issuerDetail, names, serialNumber, fingerprint, ...older } = certificate('old.example.com', 'ZeroSSL');
    const page = await openTls(t, [...CERTIFICATES, older]);
    await page.getByRole('button', { name: 'c.example.com', exact: true }).click();
    const details = page.getByRole('dialog', { name: 'c.example.com', exact: true });
    for (const text of [issuerDetail, names.join(', ').replaceAll('old.', 'c.'), serialNumber, fingerprint]) {
        await details.getByText(text, { exact: true }).waitFor();
    }
    await page.keyboard.press('Escape');
    await details.waitFor({ state: 'detached' });

    await page.getByRole('button', { name: 'old.example.com', exact: true }).click();
    const olderDetails = page.getByRole('dialog', { name: 'old.example.com', exact: true });
    await olderDetails.getByText('ZeroSSL', { exact: true }).waitFor();
    assert.equal(await olderDetails.getByText('Serial number').count(), 0);
    await olderDetails.getByRole('button', { name: 'Close', exact: true }).click();
    await olderDetails.waitFor({ state: 'detached' });
});

test('time left counts hours within a day of expiry, and sorts by it', { timeout: 90000 }, async t => {
    const expiring = (domain, issuerName, hours) => ({
        ...certificate(domain, issuerName), daysRemaining: Math.floor(hours / 24),
        validTo: new Date(Date.now() + (hours + 0.5) * 3_600_000).toUTCString(),
    });
    const page = await openTls(t, [
        expiring('a.example.com', 'ZeroSSL', 53 * 24), expiring('b.internal', null, 6), expiring('c.internal', null, -3), expiring('d.example.com', 'ZeroSSL', -7 * 24),
    ]);
    const timesLeft = () => page.locator('tbody tr td:nth-child(4)').allTextContents();
    assert.deepEqual(await timesLeft(), ['53d', '6h', '-3h', '-7d']);
    await page.getByText('Time left').click();
    assert.deepEqual(await timesLeft(), ['-7d', '-3h', '6h', '53d']);
});
