import { afterAll, describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_EVENTS, PRIORITIES, PROBLEM_REASONS, SAMPLE_DATA, TEMPLATE_LIMITS, VARIABLES, overrideProblems, previewNotification, renderNotification, renderTemplate, templateVariables, usableOverrides } from '../src/notificationEvents.js';
import { notificationsFixture } from './fixtures/notifications.mjs';

vi.mock('../src/logger.js', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const notifications = await notificationsFixture();
const { getNotificationConfig } = await import('../src/notificationConfig.js');
const triggers = Object.keys(getNotificationConfig().triggers);
afterAll(() => notifications.close());

describe('notification events', () => {
    it.each(Object.entries(NOTIFICATION_EVENTS))('%s uses only documented variables it declares', (_, event) => {
        for (const name of event.variables) {
            expect(VARIABLES).toHaveProperty(name);
        }
        for (const template of [event.title, event.message]) {
            expect(event.variables).toEqual(expect.arrayContaining(templateVariables(template)));
        }
        expect(PRIORITIES).toContain(event.priority);
    });

    it('turns each event on with an existing trigger, and covers every trigger', () => {
        const used = new Set(Object.values(NOTIFICATION_EVENTS).map(event => event.trigger).filter(Boolean));
        expect([...used].sort()).toEqual([...triggers].sort());
    });

    it('offers no secrets as variables', () => {
        expect(Object.keys(VARIABLES).filter(name => /secret|password|hash|credential|apiKey|userKey/i.test(name))).toEqual([]);
    });

    it('renders the test notification without data', () => {
        expect(renderNotification('test')).toEqual({ title: 'caddy/ui test', message: 'Notifications are working correctly.', priority: 'low' });
    });

    it('refuses an unknown event', () => {
        expect(() => renderNotification('upstream.exploded')).toThrow(/Unknown notification event/);
    });
});

describe('notification templates', () => {
    it('replaces each variable with its value as text', () => {
        expect(renderTemplate('{count} of {route}', { count: 0, route: 'a.example' })).toBe('0 of a.example');
    });

    it('leaves out a line whose optional variable is empty, and keeps every other line', () => {
        expect(renderTemplate('Fixed\nEntry: {historyEntry?}\n{instancePrefix}Upstream offline', { historyEntry: null, instancePrefix: '' }))
            .toBe('Fixed\nUpstream offline');
        expect(renderTemplate('Entry: {historyEntry?}', { historyEntry: 'x.json' })).toBe('Entry: x.json');
    });

    it('names misspelled variables, so validation catches them', () => {
        expect(templateVariables('{source_ip} {ip4} {historyEntry?} { spaced }')).toEqual(['source_ip', 'ip4', 'historyEntry']);
    });

    it('evaluates nothing: values are inserted as written, and unknown names render empty', () => {
        const data = { route: '{failure} ${process.exit()}', failure: 'HTTP 502' };
        expect(renderTemplate('{route} | ${failure} | {constructor} | {a.b} | {toString}', data))
            .toBe('{failure} ${process.exit()} | $HTTP 502 |  |  | ');
    });
});

describe('notification overrides', () => {
    it('accepts every default as an override, so a copied default always saves', () => {
        const copies = Object.fromEntries(Object.entries(NOTIFICATION_EVENTS).map(([id, { title, message, priority }]) => [id, { title, message, priority }]));
        expect(overrideProblems(copies)).toEqual([]);
        expect(usableOverrides(copies)).toEqual(copies);
    });

    it('accepts no overrides, null entries and null fields as the defaults', () => {
        expect(overrideProblems(undefined)).toEqual([]);
        expect(overrideProblems({ 'route.online': null, 'route.offline': { title: null } })).toEqual([]);
        expect(usableOverrides({ 'route.online': null, 'route.offline': { title: null } })).toEqual({});
    });

    it.each([
        ['an unknown event', { 'upstream.exploded': { title: 'Boom' } }, { event: 'upstream.exploded', reason: 'unknownEvent' }],
        ['a non-object override', { 'route.online': 'Up' }, { event: 'route.online', reason: 'invalid' }],
        ['an unknown field', { 'route.online': { body: 'Up' } }, { event: 'route.online', field: 'body', reason: 'unknownField' }],
        ['a non-text template', { 'route.online': { message: 5 } }, { event: 'route.online', field: 'message', reason: 'notText' }],
        ['a blank template', { 'route.online': { title: '  ' } }, { event: 'route.online', field: 'title', reason: 'empty' }],
        ['a long title', { 'route.online': { title: 'x'.repeat(TEMPLATE_LIMITS.title + 1) } }, { event: 'route.online', field: 'title', reason: 'tooLong', limit: TEMPLATE_LIMITS.title }],
        ['a variable the event lacks', { 'route.online': { message: '{route} {failure} {failure} {rotue}' } }, { event: 'route.online', field: 'message', reason: 'unknownVariable', variables: ['failure', 'rotue'] }],
        ['a multi-line title', { 'route.online': { title: 'Route\nrecovered' } }, { event: 'route.online', field: 'title', reason: 'invalidTitle' }],
        ['an optional title placeholder', { 'route.online': { title: '{instancePrefix?}Route recovered' } }, { event: 'route.online', field: 'title', reason: 'invalidTitle' }],
        ['an unknown priority', { 'route.online': { priority: 'urgent' } }, { event: 'route.online', field: 'priority', reason: 'invalidPriority' }],
    ])('rejects %s', (_, overrides, problem) => {
        expect(overrideProblems(overrides)).toEqual([problem]);
        expect(PROBLEM_REASONS).toContain(problem.reason);
        expect(usableOverrides(overrides)).toEqual({});
    });

    it('rejects overrides that are not an object', () => {
        expect(overrideProblems(['route.online'])).toEqual([{ reason: 'invalid' }]);
        expect(usableOverrides(['route.online'])).toEqual({});
    });

    it('keeps the usable fields of a partly invalid override', () => {
        expect(usableOverrides({ 'route.online': { title: 'Back', priority: 'urgent' } })).toEqual({ 'route.online': { title: 'Back' } });
    });

    it('renders overridden fields and keeps the defaults for the rest', () => {
        const overrides = { 'route.offline': { message: '{route} failed ({failure})', priority: 'low' } };
        expect(renderNotification('route.offline', { instancePrefix: '', route: 'a.example', failure: 'HTTP 502' }, overrides))
            .toEqual({ title: 'Route down', message: 'a.example failed (HTTP 502)', priority: 'low' });
        expect(renderNotification('route.online', { instancePrefix: '', route: 'a.example' }, overrides))
            .toEqual({ title: 'Route recovered', message: 'a.example is back up', priority: 'default' });
    });
});

describe('notification previews', () => {
    it('has a sample value for every variable', () => {
        expect(Object.keys(SAMPLE_DATA).sort()).toEqual(Object.keys(VARIABLES).sort());
    });

    it.each(Object.keys(NOTIFICATION_EVENTS))('renders the %s default with no blank variables', event => {
        const { alert, errors } = previewNotification(event, null);
        expect(errors).toEqual([]);
        expect(alert.priority).toBe(NOTIFICATION_EVENTS[event].priority);
        expect(alert.title).not.toBe('');
        expect(alert.message).not.toMatch(/: $|: \n|\{/m);
    });

    it('keeps sample data consistent with the event', () => {
        expect(previewNotification('recovery.succeeded', null).alert)
            .toEqual({ title: 'Account recovery succeeded', message: 'Time: 2026-01-01T12:00:00.000Z\nMethod: recovery\nOutcome: success\nSource IP: 192.0.2.10', priority: 'high' });
    });

    it('renders the usable fields of an override and lists the problems with the rest', () => {
        expect(previewNotification('route.offline', { message: '{route} failed: {failure}', title: '{rotue}', priority: 'low' })).toEqual({
            alert: { title: 'Route down', message: 'app.example.com failed: HTTP 502', priority: 'low' },
            errors: [{ event: 'route.offline', field: 'title', reason: 'unknownVariable', variables: ['rotue'] }],
        });
    });
});

