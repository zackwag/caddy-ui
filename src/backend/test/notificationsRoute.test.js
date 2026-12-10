import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { serve } from './fixtures/server.mjs';
import { AppError } from '../src/AppError.js';

const { sendNotification } = vi.hoisted(() => ({ sendNotification: vi.fn() }));
vi.mock('../src/notificationDelivery.js', async importOriginal => ({ ...await importOriginal(), sendNotification }));

let server;
let testUrl;
let configDir;

beforeAll(async () => {
    configDir = await mkdtemp(join(tmpdir(), 'caddy-ui-notifications-'));
    process.env.NOTIFICATIONS_CONFIG_PATH = join(configDir, 'notifications.json');
    await writeFile(process.env.NOTIFICATIONS_CONFIG_PATH, JSON.stringify({ enabled: true, provider: 'ntfy', ntfy: { url: 'http://ntfy/alerts' } }));
    const { default: notificationsRouter } = await import('../src/routes/notifications.js');
    const { loadNotificationConfig } = await import('../src/notificationConfig.js');
    await loadNotificationConfig();

    server = await serve(app => {
        app.use('/api/notifications', notificationsRouter);
    });
    testUrl = server.url + '/api/notifications/test';
});

afterAll(async () => {
    await server.close();
    await rm(configDir, { recursive: true, force: true });
    delete process.env.NOTIFICATIONS_CONFIG_PATH;
});

beforeEach(() => {
    sendNotification.mockReset().mockResolvedValue(undefined);
});

async function sendTest() {
    const response = await fetch(testUrl, { method: 'POST' });
    return { status: response.status, body: await response.json() };
}

describe('POST /api/notifications/test', () => {
    it('sends a test notification', async () => {
        const { status, body } = await sendTest();
        expect(status).toBe(200);
        expect(body.ok).toBe(true);
    });

    it('reports a failed send without the destination response', async () => {
        sendNotification.mockRejectedValue(new Error('ntfy responded 500: secret internal page'));
        const { status, body } = await sendTest();
        expect(status).toBe(502);
        expect(body.code).toBe('NOTIFICATION_SEND_FAILED');
        expect(JSON.stringify(body)).not.toContain('secret internal page');
    });

    it('reports blocked destinations with their own code', async () => {
        sendNotification.mockRejectedValue(new AppError('WEBHOOK_DESTINATION_BLOCKED', { message: 'loopback: 127.0.0.1' }));
        const { status, body } = await sendTest();
        expect(status).toBe(403);
        expect(body.code).toBe('WEBHOOK_DESTINATION_BLOCKED');
        expect(JSON.stringify(body)).not.toContain('127.0.0.1');
    });
});

describe('authentication notification configuration', () => {
    it('keeps the new trigger off when loading older configuration', async () => {
        const response = await fetch(testUrl.replace('/test', '/config'));
        expect((await response.json()).triggers.authentication).toBe(false);
    });

    it('persists the single trigger while retaining defaults for omitted categories', async () => {
        const configUrl = testUrl.replace('/test', '/config');
        const response = await fetch(configUrl, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: true, provider: 'ntfy', triggers: { authentication: true } }) });
        expect(response.status).toBe(200);
        expect((await response.json()).triggers).toMatchObject({ authentication: true, upstreamOffline: true });
        expect((await (await fetch(configUrl)).json()).triggers.authentication).toBe(true);
    });
});

describe('notification overrides', () => {
    const configUrl = () => testUrl.replace('/test', '/config');
    const put = async body => {
        const response = await fetch(configUrl(), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
    };
    const base = { enabled: true, provider: 'ntfy', ntfy: { url: 'http://ntfy/alerts' } };

    it('rejects unusable overrides with the reason for each, and keeps the saved configuration', async () => {
        await put({ ...base, overrides: { test: { title: 'Saved' } } });
        const { status, body } = await put({ ...base, overrides: { test: { title: '{rotue}', priority: 'urgent' }, 'upstream.exploded': {} } });
        expect(status).toBe(400);
        expect(body.code).toBe('VALIDATION_FAILED');
        expect(body.errors).toEqual([
            { event: 'test', field: 'title', reason: 'unknownVariable', variables: ['rotue'] },
            { event: 'test', field: 'priority', reason: 'invalidPriority' },
            { event: 'upstream.exploded', reason: 'unknownEvent' },
        ]);
        expect((await (await fetch(configUrl())).json()).overrides).toEqual({ test: { title: 'Saved' } });
    });

    it('saves overrides that survive a restart, and the test notification uses them', async () => {
        const overrides = { test: { title: 'Hello from caddy/ui', priority: 'high' }, 'route.offline': { message: '{route}: {failure}' } };
        expect((await put({ ...base, overrides })).body.overrides).toEqual(overrides);

        const { loadNotificationConfig } = await import('../src/notificationConfig.js');
        expect((await loadNotificationConfig()).overrides).toEqual(overrides);

        await sendTest();
        expect(sendNotification.mock.calls[0][1]).toEqual({ title: 'Hello from caddy/ui', message: 'Notifications are working correctly.', priority: 'high' });
    });

    it('resets an override when it is left out', async () => {
        await put({ ...base, overrides: { test: { title: 'Custom' } } });
        expect((await put({ ...base, overrides: {} })).body.overrides).toEqual({});
    });

    it('ignores an unusable stored override instead of failing to load', async () => {
        await writeFile(process.env.NOTIFICATIONS_CONFIG_PATH, JSON.stringify({ ...base, overrides: { test: { title: 'Kept', message: '{secret}' }, 'gone.event': { title: 'x' } } }));
        const { loadNotificationConfig } = await import('../src/notificationConfig.js');
        expect((await loadNotificationConfig()).overrides).toEqual({ test: { title: 'Kept' } });
    });
});

describe('notification template editor support', () => {
    const url = path => testUrl.replace('/test', path);

    it('lists every event with its defaults, the priorities and the limits', async () => {
        const { NOTIFICATION_EVENTS, PRIORITIES, TEMPLATE_LIMITS } = await import('../src/notificationEvents.js');
        expect(await (await fetch(url('/events'))).json()).toEqual({ events: NOTIFICATION_EVENTS, priorities: PRIORITIES, limits: TEMPLATE_LIMITS });
    });

    it('previews a template with sample data and sends nothing', async () => {
        const response = await fetch(url('/preview'), { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event: 'upstream.offline', override: { message: '{label} down', priority: 'urgent' } }) });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            alert: { title: 'Upstream offline', message: 'app.example.com (10.0.0.5:8080) down', priority: 'high' },
            errors: [{ event: 'upstream.offline', field: 'priority', reason: 'invalidPriority' }],
        });
        expect(sendNotification).not.toHaveBeenCalled();
    });

    it.each([undefined, 'upstream.exploded', '__proto__', 'constructor'])('refuses to preview the event %s', async event => {
        const response = await fetch(url('/preview'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event }) });
        expect(response.status).toBe(400);
        expect((await response.json()).code).toBe('VALIDATION_FAILED');
    });
});

