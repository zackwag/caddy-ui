import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../../', import.meta.url));
const workflow = channel => parse(readFileSync(join(root, '.github/workflows', channel + '.yml'), 'utf8'));
const cacheEntries = value => value.trim().split(/\r?\n/).map(line =>
    Object.fromEntries(line.split(',').map(field => field.trim().split('='))));
const publicationChannels = document => Object.values(document.jobs).flatMap(job =>
    (job.steps || []).flatMap(step => [...(step.run || '').matchAll(/publish-versions\.sh\s+(\S+)/g)]
        .map(match => match[1])));

// Every image a channel publishes, by the inputs it gives image.yml.
const published = document => Object.fromEntries(Object.entries(document.jobs)
    .filter(([, job]) => job.uses === './.github/workflows/image.yml')
    .map(([name, job]) => [name, job.with]));
const tagValues = tags => tags.trim().split(/\r?\n/).map(tag =>
    tag.split(',').map(field => field.trim()).find(field => field.startsWith('value='))?.slice('value='.length));

test('image builds refresh base images, isolate layer caches by channel and push only the tags they are given', () => {
    const { on, jobs } = workflow('image');
    const { steps, outputs } = jobs.build;
    const [build, ...others] = steps.filter(step => step.uses?.startsWith('docker/build-push-action@')).map(step => step.with);
    assert.deepEqual(others, []);
    assert.equal(build.push, true);
    assert.equal(build.pull, true, 'resolves current base images, including intermediate and COPY stages');
    assert.notEqual(String(build['no-cache']).toLowerCase(), 'true', 'ordinary cached layers remain usable');
    assert.deepEqual(build.platforms.split(','), ['linux/amd64', 'linux/arm64']);
    const scope = '${{ inputs.channel }}-${{ inputs.component }}';
    assert.deepEqual(cacheEntries(build['cache-from']).map(entry => [entry.type, entry.scope]), [['gha', scope]]);
    assert.deepEqual(cacheEntries(build['cache-to']).map(entry => [entry.type, entry.scope, entry.mode]), [['gha', scope, 'max']]);
    const metadata = steps.filter(step => step.uses?.startsWith('docker/metadata-action@'));
    assert.equal(metadata.length, 1, 'one image-tag source');
    assert.equal(metadata[0].with.images, 'zackwag/caddy-ui-${{ inputs.component }}');
    assert.equal(metadata[0].with.tags, '${{ inputs.tags }}');
    assert(!metadata[0].with.flavor || metadata[0].with.flavor.trim() === 'latest=false', 'no implicit latest alias');
    assert.equal(build.tags, '${{ steps.meta.outputs.tags }}');
    assert.equal(build['build-args'].trim(), 'APP_VERSION=${{ steps.source.outputs.version }}');
    // The caller's ref and version reach the build, and the version it was built with goes back
    assert.equal(steps.find(step => step.uses?.startsWith('actions/checkout@')).with.ref, '${{ inputs.ref }}');
    assert.equal(steps.find(step => step.id === 'source').env.VERSION, '${{ inputs.version }}');
    assert.equal(outputs.version, '${{ steps.source.outputs.version }}');
    assert.equal(on.workflow_call.outputs.version.value, '${{ jobs.build.outputs.version }}');
});

for (const [name, channel] of [['release', 'stable'], ['edge', 'edge'], ['beta', 'beta']]) {
    test(`${name} publishes both images and their versions on its own channel only`, () => {
        const document = workflow(name);
        const images = published(document);
        assert.deepEqual(Object.keys(images), ['docker-backend', 'docker-frontend']);
        assert.deepEqual({ ...images['docker-backend'], component: 'frontend' }, images['docker-frontend'], 'both images build from the same source');
        for (const [job, { component, channel: imageChannel, tags }] of Object.entries(images)) {
            assert.equal(job, 'docker-' + component);
            assert.equal(imageChannel, channel);
            if (channel === 'stable') {
                assert(!tagValues(tags).some(value => ['edge', 'beta'].includes(value)), component + ' cannot publish a prerelease alias');
            } else {
                assert.deepEqual(tagValues(tags), [channel], component + ' cannot publish aliases belonging to another channel');
            }
        }
        assert.deepEqual(publicationChannels(document), [channel], 'version records follow the published image channel');
    });
}

test('edge follows main pushes while beta remains manually selected', () => {
    assert.deepEqual(workflow('edge').on.push.branches, ['main']);
    assert(!Object.hasOwn(workflow('edge').on, 'pull_request'));
    assert.deepEqual(Object.keys(workflow('beta').on), ['workflow_dispatch']);
    // An edge run builds what its own push changed, so a replaced run's image would never be built
    const { concurrency } = workflow('edge');
    assert.deepEqual([concurrency.queue, concurrency['cancel-in-progress']], ['max', false]);
});

// Exercises the record-versions CLI with explicitly selected components, not
// GitHub's needs expressions.
test('beta record-versions CLI updates preserve other channels and omitted components', t => {
    const directory = mkdtempSync(join(tmpdir(), 'caddy-ui-channels-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const original = { schema: 1, channels: {
        stable: { backend: ['3.7.0'], frontend: ['3.7.0'] },
        edge: { backend: ['edge-1111111'], frontend: ['edge-2222222'] },
        beta: { backend: ['beta-3333333'], frontend: ['beta-4444444'] },
    } };
    const file = join(directory, 'versions.json');
    for (const components of [['backend'], ['frontend'], ['backend', 'frontend']]) {
        writeFileSync(file, JSON.stringify(original));
        for (const channel of publicationChannels(workflow('beta'))) {
            execFileSync(process.execPath, [join(root, '.github/scripts/record-versions.mjs'), file, channel,
                ...components.map(component => `${component}=beta-abcdef0`)]);
        }
        const actual = JSON.parse(readFileSync(file, 'utf8'));
        assert.deepEqual(actual.channels.stable, original.channels.stable);
        assert.deepEqual(actual.channels.edge, original.channels.edge);
        for (const component of ['backend', 'frontend']) {
            assert.deepEqual(actual.channels.beta[component], components.includes(component)
                ? ['beta-abcdef0', ...original.channels.beta[component]] : original.channels.beta[component]);
        }
    }
});

test('record-versions refuses to replace a versions file it cannot read', t => {
    const directory = mkdtempSync(join(tmpdir(), 'caddy-ui-channels-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const file = join(directory, 'versions.json');
    const script = join(root, '.github/scripts/record-versions.mjs');
    writeFileSync(file, '{ truncated');
    assert.throws(() => execFileSync(process.execPath, [script, file, 'edge', 'backend=edge-abcdef0'], { stdio: 'pipe' }));
    assert.equal(readFileSync(file, 'utf8'), '{ truncated');
    rmSync(file);
    execFileSync(process.execPath, [script, file, 'edge', 'backend=edge-abcdef0']);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).channels.edge.backend, ['edge-abcdef0']);
});
