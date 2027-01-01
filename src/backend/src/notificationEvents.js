// What caddy/ui notifies about, separate from how it's delivered. Each event
// has a stable id, the trigger that turns it on, the variables its producer
// supplies, and its default title, message and priority.
//
// Titles and messages are templates: `{name}` is replaced by that variable's
// value, and nothing is evaluated. A line with an optional placeholder,
// `{name?}`, is left out when that variable is empty, so optional details don't
// leave a blank label behind.

// Every variable an event can supply. Values are rendered as text, formatted for reading.
export const VARIABLES = {
    instance: 'Name of the instance the event is about',
    instancePrefix: 'The instance name in brackets, followed by a space, when caddy/ui manages several instances; otherwise empty',
    upstream: 'Address of the upstream, as Caddy dials it (`host:port`)',
    label: 'The upstream with the domains it serves, such as `app.example.com (10.0.0.5:8080)`, or just its address',
    route: 'Host name the route check requested',
    failure: 'Why the route check failed, such as `HTTP 502` or a connection error',
    certificate: 'Name the certificate was issued for, such as `*.example.com`',
    days: 'Whole days until expiry',
    expiresIn: '`days` with its unit, such as `1 day` or `3 days`',
    expiresOn: 'Expiry date, as `YYYY-MM-DD`',
    token: 'Name of the API token (never its secret)',
    versions: 'Each component with an update, such as `backend v3.10.0 → v3.11.0`',
    releaseNotes: 'Link to the release notes',
    method: 'Sign-in method id: `password`, `password-totp`, `totp`, `passkey`, `oidc` or `recovery`',
    methodName: 'Sign-in method in words, such as `Password sign-in`',
    outcome: '`success` or `failure`',
    timestamp: 'When it happened, as an ISO 8601 timestamp',
    sourceIp: 'IP address the attempt came from, or `unknown`',
    count: 'How many more happened during the cooldown',
    changed: 'What changed: `Caddyfile`, `live configuration`, or both',
    detectedAt: 'When the change was detected, as an ISO 8601 timestamp',
    historyEntry: 'Caddyfile history entry holding the changed file, or empty',
};

// Values a preview fills in, so a template reads like a real alert. Clearly
// sample data: documentation addresses and example names only.
export const SAMPLE_DATA = {
    instance: 'Alpha',
    instancePrefix: '[Alpha] ',
    upstream: '10.0.0.5:8080',
    label: 'app.example.com (10.0.0.5:8080)',
    route: 'app.example.com',
    failure: 'HTTP 502',
    certificate: '*.example.com',
    days: 3,
    expiresIn: '3 days',
    expiresOn: '2026-01-04',
    token: 'Home Assistant',
    versions: 'backend v3.10.0 → v3.11.0',
    releaseNotes: 'https://github.com/zackwag/caddy-ui/releases',
    method: 'password',
    methodName: 'Password sign-in',
    outcome: 'failure',
    timestamp: '2026-01-01T12:00:00.000Z',
    sourceIp: '192.0.2.10',
    count: 2,
    changed: 'Caddyfile and live configuration',
    detectedAt: '2026-01-01T12:00:00.000Z',
    historyEntry: 'Caddyfile-2026-01-01T12-00-00-000Z.json',
};

// Where an event's own sample differs, so the preview stays consistent with it
const RECOVERY_SAMPLE = { method: 'recovery', methodName: 'Account recovery' };
const EVENT_SAMPLES = {
    'authentication.succeeded': { outcome: 'success' },
    'authentication.passwordFallback': { outcome: 'success' },
    'recovery.succeeded': { ...RECOVERY_SAMPLE, outcome: 'success' },
    'recovery.failed': RECOVERY_SAMPLE,
    'recovery.failedRepeatedly': RECOVERY_SAMPLE,
};

export const PRIORITIES = ['low', 'default', 'high'];

const UPSTREAM = ['instance', 'instancePrefix', 'upstream', 'label'];
const ROUTE = ['instance', 'instancePrefix', 'route'];
const AUTHENTICATION = ['method', 'methodName', 'outcome', 'timestamp', 'sourceIp'];
const AUTHENTICATION_DETAILS = 'Time: {timestamp}\nMethod: {method}\nOutcome: {outcome}\nSource IP: {sourceIp}';
const AUTHENTICATION_SUMMARY = '{count} additional failed {method} attempts during the cooldown. Latest attempt: {timestamp}. Latest source IP: {sourceIp}.';
const CONFIGURATION = ['instance', 'changed', 'detectedAt', 'historyEntry'];
const CONFIGURATION_DETAILS = 'Changed: {changed}\nDetected: {detectedAt}\nSource: unknown, outside a tracked caddy/ui operation\nHistory entry: {historyEntry?}';

export const NOTIFICATION_EVENTS = {
    'upstream.offline': {
        trigger: 'upstreamOffline', variables: UPSTREAM,
        title: 'Upstream offline', message: '{instancePrefix}{label} is unreachable', priority: 'high',
    },
    'upstream.online': {
        trigger: 'upstreamOnline', variables: UPSTREAM,
        title: 'Upstream recovered', message: '{instancePrefix}{label} is back online', priority: 'default',
    },
    'route.offline': {
        trigger: 'routeOffline', variables: [...ROUTE, 'failure'],
        title: 'Route down', message: '{instancePrefix}{route} is down: {failure}', priority: 'high',
    },
    'route.online': {
        trigger: 'routeOnline', variables: ROUTE,
        title: 'Route recovered', message: '{instancePrefix}{route} is back up', priority: 'default',
    },
    'certificate.expiring': {
        trigger: 'certExpiring', variables: ['instance', 'instancePrefix', 'certificate', 'days', 'expiresIn'],
        title: 'Certificate expiring', message: '{instancePrefix}{certificate} expires in {expiresIn}', priority: 'high',
    },
    'apiToken.expiring': {
        trigger: 'apiTokenExpiring', variables: ['token', 'days', 'expiresIn', 'expiresOn'],
        title: 'API token expiring', message: 'API token "{token}" expires in {expiresIn} ({expiresOn})', priority: 'high',
    },
    'update.available': {
        trigger: 'updateAvailable', variables: ['versions', 'releaseNotes'],
        title: 'caddy/ui update available', message: '{versions}. Release notes: {releaseNotes}', priority: 'default',
    },
    'authentication.succeeded': {
        trigger: 'authentication', variables: AUTHENTICATION,
        title: '{methodName} succeeded', message: AUTHENTICATION_DETAILS, priority: 'default',
    },
    'authentication.failed': {
        trigger: 'authentication', variables: AUTHENTICATION,
        title: '{methodName} failed', message: AUTHENTICATION_DETAILS, priority: 'default',
    },
    'authentication.failedRepeatedly': {
        trigger: 'authentication', variables: [...AUTHENTICATION, 'count'],
        title: '{methodName} failed', message: AUTHENTICATION_SUMMARY, priority: 'default',
    },
    // A password that worked although stronger passkeys are set up, which can mean it leaked
    'authentication.passwordFallback': {
        trigger: 'authentication', variables: AUTHENTICATION,
        title: 'Password sign-in while passkeys are configured', message: AUTHENTICATION_DETAILS, priority: 'high',
    },
    'recovery.succeeded': {
        trigger: 'authentication', variables: AUTHENTICATION,
        title: '{methodName} succeeded', message: AUTHENTICATION_DETAILS, priority: 'high',
    },
    'recovery.failed': {
        trigger: 'authentication', variables: AUTHENTICATION,
        title: '{methodName} failed', message: AUTHENTICATION_DETAILS, priority: 'high',
    },
    'recovery.failedRepeatedly': {
        trigger: 'authentication', variables: [...AUTHENTICATION, 'count'],
        title: '{methodName} failed', message: AUTHENTICATION_SUMMARY, priority: 'high',
    },
    'configuration.changed': {
        trigger: 'configurationChange', variables: CONFIGURATION,
        title: 'Configuration changed outside caddy/ui', message: `Instance: {instance}\n${CONFIGURATION_DETAILS}`, priority: 'high',
    },
    'configuration.changedRepeatedly': {
        trigger: 'configurationChange', variables: [...CONFIGURATION, 'count'],
        title: 'Configuration changed outside caddy/ui',
        message: `{count} additional unexplained configuration changes on {instance} during the cooldown.\n${CONFIGURATION_DETAILS}`,
        priority: 'high',
    },
    // Sent from the settings page, whatever the triggers
    test: {
        trigger: null, variables: [],
        title: 'caddy/ui test', message: 'Notifications are working correctly.', priority: 'low',
    },
};

// Any braced name without spaces, so a misspelled one is still validated as a variable
const PLACEHOLDER = /\{([^{}\s?]+)(\?)?\}/g;

// The variables a template names, in order.
export function templateVariables(template) {
    return [...template.matchAll(PLACEHOLDER)].map(([, name]) => name);
}

export function renderTemplate(template, data) {
    // Own properties only, so `{constructor}` can't reach the prototype
    const value = name => (!Object.hasOwn(data, name) || data[name] === undefined || data[name] === null ? '' : String(data[name]));
    return template.split('\n')
        .filter(line => [...line.matchAll(PLACEHOLDER)].every(([, name, optional]) => !optional || value(name)))
        .join('\n').replace(PLACEHOLDER, (_, name) => value(name));
}

// Longest template accepted, in characters. Providers limit what they display
// further; this only keeps stored configuration a sane size.
export const TEMPLATE_LIMITS = { title: 256, message: 4096 };

// Every `reason` overrideProblems reports.
export const PROBLEM_REASONS = ['invalid', 'unknownEvent', 'unknownField', 'notText', 'empty', 'tooLong', 'unknownVariable', 'invalidTitle', 'invalidPriority'];

// Why one field of a saved override can't be used, or null when it can.
function fieldProblem(definition, field, value) {
    if (field === 'priority') {
        return PRIORITIES.includes(value) ? null : { reason: 'invalidPriority' };
    }
    if (!Object.hasOwn(TEMPLATE_LIMITS, field)) {
        return { reason: 'unknownField' };
    }
    if (typeof value !== 'string') {
        return { reason: 'notText' };
    }
    if (!value.trim()) {
        return { reason: 'empty' };
    }
    if (value.length > TEMPLATE_LIMITS[field]) {
        return { reason: 'tooLong', limit: TEMPLATE_LIMITS[field] };
    }
    const unknown = [...new Set(templateVariables(value))].filter(name => !definition.variables.includes(name));
    if (unknown.length) {
        return { reason: 'unknownVariable', variables: unknown };
    }
    // A title is one line, and an optional placeholder would drop all of it
    if (field === 'title' && (value.includes('\n') || [...value.matchAll(PLACEHOLDER)].some(([, , optional]) => optional))) {
        return { reason: 'invalidTitle' };
    }
    return null;
}

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

// Every reason `overrides` can't be saved: `{ event, field?, reason, ... }`.
// `overrides` maps an event id to its own title, message and priority, each
// optional; a missing or null field keeps the default.
export function overrideProblems(overrides) {
    if (overrides === undefined || overrides === null) {
        return [];
    }
    if (!isObject(overrides)) {
        return [{ reason: 'invalid' }];
    }
    const problems = [];
    for (const [event, override] of Object.entries(overrides)) {
        const definition = Object.hasOwn(NOTIFICATION_EVENTS, event) ? NOTIFICATION_EVENTS[event] : null;
        if (!definition) {
            problems.push({ event, reason: 'unknownEvent' });
            continue;
        }
        if (override === null) {
            continue;
        }
        if (!isObject(override)) {
            problems.push({ event, reason: 'invalid' });
            continue;
        }
        for (const [field, value] of Object.entries(override)) {
            const problem = value === null ? null : fieldProblem(definition, field, value);
            if (problem) {
                problems.push({ event, field, ...problem });
            }
        }
    }
    return problems;
}

// The usable part of `overrides`: valid fields only, empty entries dropped.
export function usableOverrides(overrides) {
    if (!isObject(overrides)) {
        return {};
    }
    const usable = {};
    for (const [event, override] of Object.entries(overrides)) {
        if (!Object.hasOwn(NOTIFICATION_EVENTS, event) || !isObject(override)) {
            continue;
        }
        const fields = Object.fromEntries(Object.entries(override)
            .filter(([field, value]) => value !== null && !fieldProblem(NOTIFICATION_EVENTS[event], field, value)));
        if (Object.keys(fields).length) {
            usable[event] = fields;
        }
    }
    return usable;
}

// The alert for `event`, given its variables, with the user's `overrides`
// (as saved in the notification configuration) in place of the defaults.
export function renderNotification(event, data = {}, overrides = {}) {
    const definition = NOTIFICATION_EVENTS[event];
    if (!definition) {
        throw new Error(`Unknown notification event: ${event}`);
    }
    const override = Object.hasOwn(overrides, event) ? overrides[event] : {};
    return {
        title: renderTemplate(override.title ?? definition.title, data),
        message: renderTemplate(override.message ?? definition.message, data),
        priority: override.priority ?? definition.priority,
    };
}

// What `event` would send with `override` in place of its defaults, filled in
// with sample data, and why the override couldn't be saved. Sends nothing.
export function previewNotification(event, override) {
    const overrides = { [event]: override ?? null };
    const definition = NOTIFICATION_EVENTS[event];
    const sample = { ...SAMPLE_DATA, ...EVENT_SAMPLES[event] };
    const data = Object.fromEntries(definition.variables.map(name => [name, sample[name]]));
    return { alert: renderNotification(event, data, usableOverrides(overrides)), errors: overrideProblems(overrides) };
}

