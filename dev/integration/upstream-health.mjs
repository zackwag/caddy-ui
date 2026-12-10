import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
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
}
:80 {
    reverse_proxy ${dial} {
        health_uri /ready
        health_interval 250ms
    }
}
http://other.test {
    reverse_proxy 127.0.0.1:18082 {
        health_uri /ready
        health_interval 250ms
    }
}
http://:18081, http://:18082 {
    bind 127.0.0.1
    root * ${directory}
    file_server
}
`;
    const saved = await stack.api('/caddyfile?fmt=false&sort=false', { method: 'PUT', body: config, plain: true });
    assert.equal(saved.status, 200);
    async function expectState(online) {
        await until(async () => (await stack.api('/health')).data,
            rows => rows.length === 2 && rows.every(row => row.source === 'caddy-active' && row.online === online),
            { signal: t.signal, intervalMs: 500, timeoutMs: 30000, message: `Expected Caddy health ${online}` });
        const { data } = await stack.api('/status');
        assert.equal(data.upstreamsTotal, 2);
        assert.equal(data.upstreamsOnline, online ? 2 : 0);
    }
    await expectState(false);
    await stack.harness.run(['exec', alpha.instance.containerName, 'touch', `${directory}/ready`]);
    await expectState(true);
    assert.equal((await fetch(alpha.httpUrl + '/ready')).status, 200);

    const reloaded = await stack.api('/caddyfile?fmt=false&sort=false', {
        method: 'PUT', body: config.replace('file_server', 'header X-Reload yes\n    file_server'), plain: true,
    });
    assert.equal(reloaded.status, 200);
    const started = Date.now();
    for (;;) {
        const { data: rows } = await stack.api('/health');
        assert.equal(rows.length, 2);
        // Caddy can publish a fresh unhealthy value during reload. The regression is a switch to TCP.
        assert.ok(rows.every(row => row.source === 'caddy-active'), JSON.stringify(rows));
        if (Date.now() - started >= 10000) {break;}
        await delay(500, undefined, { signal: t.signal });
    }
});
