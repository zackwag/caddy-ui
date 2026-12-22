// What the backend and frontend packages must agree on. They're built and
// deployed separately, so nothing else connects these lists.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { API_TOKEN_SCOPES } from '../src/backend/src/apiTokenPolicy.js';
import { ERROR_REGISTRY } from '../src/backend/src/errorRegistry.js';
import { REQUIRED_VARS } from '../src/backend/src/customThemes.js';
import { DEFAULT_INSTANCE_ID, INSTANCE_DEFAULTS } from '../src/backend/src/instances.js';
import { getNotificationConfig } from '../src/backend/src/notificationConfig.js';
import { PROVIDERS } from '../src/backend/src/notificationDelivery.js';
import { NOTIFICATION_EVENTS, PRIORITIES, PROBLEM_REASONS, VARIABLES } from '../src/backend/src/notificationEvents.js';
import { summarizeRoute } from '../src/backend/src/routeSummaries.js';
import { DEFAULT_SETTINGS as BACKEND_SETTINGS } from '../src/backend/src/settings.js';
import en from '../src/frontend/src/i18n/locales/en.js';
import { API_TOKEN_SCOPE_KEYS, DEFAULT_SETTINGS as FRONTEND_SETTINGS, INSTANCE_DEFAULTS as FRONTEND_INSTANCE_DEFAULTS } from '../src/frontend/src/settings.js';
import { NOTIFICATION_PROVIDERS } from '../src/frontend/src/notificationProviders.js';
import { DEFAULT_PALETTES, THEME_LIST, THEME_VAR_KEYS } from '../src/frontend/src/styles.js';
import { DEFAULT_INSTANCE_ID as FRONTEND_INSTANCE_ID } from '../src/frontend/src/utils/api.js';
import { ERROR_MESSAGES } from '../src/frontend/src/utils/errorRegistry.js';
import { getRouteHost } from '../src/frontend/src/utils/routes.js';

const message = key => key.split('.').reduce((catalog, name) => catalog?.[name], en);

test('every error the backend reports has a message in the UI', () => {
    assert.deepEqual(Object.keys(ERROR_REGISTRY).filter(code => typeof message(ERROR_MESSAGES[code] ?? '') !== 'string'), []);
});

test('custom themes must define exactly the variables built-in themes do', () => {
    assert.deepEqual([...REQUIRED_VARS].sort(), [...THEME_VAR_KEYS].sort());
    for (const theme of THEME_LIST) {
        assert.deepEqual(Object.keys(theme.vars).sort(), [...REQUIRED_VARS].sort(), theme.id);
    }
});

test('the UI starts from the settings the backend stores', () => {
    // Shown once on first run, then never read by the UI
    const { firstTimeRun, ...stored } = BACKEND_SETTINGS;
    assert.equal(firstTimeRun, true);
    assert.deepEqual(FRONTEND_SETTINGS, stored);
    assert.deepEqual(DEFAULT_PALETTES, { dark: BACKEND_SETTINGS.darkPalette, light: BACKEND_SETTINGS.lightPalette });
});

test('a new instance starts from the paths the backend defaults to', () => {
    // The form's blank container name means local mode, not the backend's default container
    const { containerName, ...paths } = INSTANCE_DEFAULTS;
    assert.equal(typeof containerName, 'string');
    assert.deepEqual(FRONTEND_INSTANCE_DEFAULTS, paths);
    assert.equal(FRONTEND_INSTANCE_ID, DEFAULT_INSTANCE_ID);
});

test('the UI offers exactly the API token scopes and notification providers the backend accepts', () => {
    assert.deepEqual(Object.keys(API_TOKEN_SCOPE_KEYS), [...API_TOKEN_SCOPES]);
    assert.deepEqual(Object.values(API_TOKEN_SCOPE_KEYS).filter(key => typeof message(key) !== 'string'), []);
    const settings = (providers, keysOf) => Object.entries(providers).map(([id, provider]) => [id, keysOf(provider)]);
    assert.deepEqual(settings(NOTIFICATION_PROVIDERS, provider => provider.fields.map(field => field.key)),
        settings(PROVIDERS, provider => Object.keys(provider.defaults)));
});

test('every notification trigger is labeled in the UI', () => {
    assert.deepEqual(Object.keys(getNotificationConfig().triggers).filter(trigger => typeof message(`notifications.${trigger}`) !== 'string'), []);
});

test("the documentation's mdBook themes use the UI's default palettes", () => {
    const css = readFileSync(new URL('../docs/theme/palettes.css', import.meta.url), 'utf8');
    const modes = { light: 'light', rust: 'light', navy: 'dark', coal: 'dark', ayu: 'dark' };
    const themes = Object.fromEntries([...css.matchAll(/^\.(\w+) \{([^}]*)\}/gm)].map(([, name, body]) =>
        [name, Object.fromEntries([...body.matchAll(/--app-([\w-]+): ([^;]+);/g)].map(([, name, value]) => [`--${name}`, value]))]));
    assert.deepEqual(Object.keys(themes).sort(), Object.keys(modes).sort());
    for (const [name, mode] of Object.entries(modes)) {
        assert.deepEqual(themes[name], THEME_LIST.find(theme => theme.id === DEFAULT_PALETTES[mode]).vars, name);
    }
});

test('the message editor labels every notification event, variable, priority and problem', () => {
    const keys = [
        ...Object.keys(NOTIFICATION_EVENTS).map(id => `notifications.events.${id}`),
        ...Object.keys(VARIABLES).map(name => `notifications.variableDescriptions.${name}`),
        ...PRIORITIES.map(priority => `notifications.priorities.${priority}`),
        ...PROBLEM_REASONS.map(reason => `notifications.problems.${reason}`),
    ];
    assert.deepEqual(keys.filter(key => typeof message(key) !== 'string'), []);
});

test('the documentation lists every notification event and variable as the backend defines them', () => {
    const markdown = readFileSync(new URL('../docs/src/integrations.md', import.meta.url), 'utf8');
    const start = markdown.indexOf('## Notification events');
    const section = markdown.slice(start, markdown.indexOf('\n## ', start));
    const rows = [...section.matchAll(/^\| `([\w.]+)` \| (.*) \|$/gm)].map(([, name, rest]) => [name, rest.split(' | ')]);
    const priority = { low: 'Low', default: 'Normal', high: 'High' };
    const events = Object.fromEntries(rows.filter(([, cells]) => cells.length === 3));
    assert.deepEqual(Object.keys(events), Object.keys(NOTIFICATION_EVENTS));
    for (const [id, event] of Object.entries(NOTIFICATION_EVENTS)) {
        const [trigger, documentedPriority, variables] = events[id];
        if (event.trigger) {
            assert.equal(trigger, message(`notifications.${event.trigger}`), id);
        }
        assert.equal(documentedPriority, priority[event.priority], id);
        assert.deepEqual([...variables.matchAll(/`(\w+)`/g)].map(([, name]) => name), event.variables, id);
    }
    const variables = Object.fromEntries(rows.filter(([, cells]) => cells.length === 1).map(([name, [contents]]) => [name, contents]));
    assert.deepEqual(variables, VARIABLES);
});

test('the UI looks up titles and maintenance by the domain the backend stores them under', () => {
    const route = summarizeRoute('srv0', {}, { '@id': 'route', match: [{ host: ['a.example', 'b.example'] }] }, new Set());
    assert.equal(getRouteHost(route), route.managed.domain);
});
