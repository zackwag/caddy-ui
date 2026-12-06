import assert from 'node:assert/strict';
import test from 'node:test';
import { until } from '../dev-caddy/harness.mjs';
import { useTestStack } from './stack.mjs';

test('uses Caddy health across isolated loopback networks and follows recovery', { timeout: 90000 }, async t => {
    const stack = await useTestStack(t);
    const alpha = stack.instances.get('alpha');
    // The backend runs outside the container. Only Caddy can use this listener.
    const dial = '127.0.0.1:18081';
    const directory = '/tmp/upstream-health';
    await stack.harness.run(['exec', alpha.instance.containerName, 'mkdir', directory]);
    const config = `{
    admin 0.0.0.0:2019
    auto_https off
    metrics
}
:80 {
    reverse_proxy ${dial} {
        health_uri /ready
        health_interval 250ms
    }
}
http://:18081 {
    bind 127.0.0.1
    root * ${directory}
    file_server
}
`;
    const saved = await stack.api('/caddyfile?fmt=false&sort=false', { method: 'PUT', body: config, plain: true });
    assert.equal(saved.status, 200);
    async function expectState(online) {
        await until(async () => (await stack.api('/health')).data,
            rows => rows.some(row => row.upstream === dial && row.source === 'caddy-active' && row.online === online),
            { signal: t.signal, intervalMs: 500, timeoutMs: 30000, message: `Expected Caddy health ${online}` });
        const { data } = await stack.api('/status');
        assert.equal(data.upstreamsTotal, 1);
        assert.equal(data.upstreamsOnline, Number(online));
    }
    await expectState(false);
    await stack.harness.run(['exec', alpha.instance.containerName, 'touch', `${directory}/ready`]);
    await expectState(true);
    assert.equal((await fetch(alpha.httpUrl + '/ready')).status, 200);
});
