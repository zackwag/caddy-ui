import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Harness } from '../../dev/dev-caddy/harness.mjs';
import { captureScreenshots } from './capture.mjs';
import { renderScreenshots } from './screenshot.mjs';

test('real authenticated documentation capture renders all views and rejects missing API data', { timeout: 120000 }, async t => {
    const directory = await mkdtemp(join(tmpdir(), 'caddy-docs-check-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const capturePath = join(directory, 'capture.json');
    const outputDirectory = join(directory, 'images');
    let harness;
    const capture = await captureScreenshots({ output: capturePath, onNamespace: project => { harness = new Harness(project); } });
    assert.deepEqual(await harness.names(), []);
    assert.deepEqual(await harness.names('volume'), []);
    const records = capture.scenarios[0].requests;
    assert.equal(records.find(record => record.request.path === '/auth/status').response.body.authenticated, true);
    const body = path => records.find(record => record.request.path === path).response.body;
    assert.equal(body('/route-notes')['example.com'], 'Home Assistant');
    assert.equal(body('/route-notes')['media.home.arpa'], 'Jellyfin');
    assert.equal(body('/route-notes')['api.internal'], 'Internal API');
    assert.equal(body('/tls').length, 3);
    assert(body('/tls').every(cert => cert.isManaged && cert.isInternal && cert.status === 'valid'));
    assert(body('/metrics').totalRequests > 0);
    assert(body('/metrics').statusGroups['2xx'] > 0);
    assert(body('/metrics').statusGroups['5xx'] > 0);
    assert(body('/logs?excludeOwn=true').lines.length > 0);
    assert(body('/logs?excludeOwn=true').lines.every(line => line.includes('"logger":"http.log.access')), 'The Logs view shows only site traffic');
    assert.deepEqual(body('/health').map(check => check.upstream).sort(), ['api:8080', 'homeassistant:8123', 'jellyfin:8096']);
    assert(Object.values(body('/notifications/config').triggers).some(Boolean));
    assert(body('/health').length > 0);
    assert(body('/health').every(check => check.online && Object.hasOwn(body('/health/uptime'), check.upstream)));
    assert(Object.values(body('/health/uptime')).some(stats => stats.total >= 48));
    assert.equal(Object.keys(body('/health/uptime?kind=route')).length, 3);
    const serialized = await readFile(capturePath, 'utf8');
    assert(!serialized.includes('set-cookie'));
    assert(!serialized.includes('recoveryKey'));
    assert(!serialized.includes('csrfToken'));
    const views = await renderScreenshots({ capturePath, outputDirectory });
    assert.equal(views.length, 8);
    for (const view of views) {
        assert((await stat(join(outputDirectory, view + '.png'))).size > 1000);
    }

    capture.scenarios[0].requests = records.filter(record => record.request.path !== '/settings');
    await writeFile(capturePath, JSON.stringify(capture));
    const rejectedOutput = join(directory, 'rejected');
    await assert.rejects(renderScreenshots({ capturePath, outputDirectory: rejectedOutput }), /Unrecorded|unrecorded/);
    assert.deepEqual(await readdir(rejectedOutput), [], 'A missing response must not publish an error screenshot');
});
