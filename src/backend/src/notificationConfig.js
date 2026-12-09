import { AppError } from './AppError.js';
import { createJsonStore } from './jsonFile.js';
import logger from './logger.js';
import { PROVIDERS } from './notificationDelivery.js';
import { overrideProblems, usableOverrides } from './notificationEvents.js';

const CONFIG_PATH = process.env.NOTIFICATIONS_CONFIG_PATH || '/etc/caddy-ui/notifications.json';

const DEFAULT_DEBOUNCE_MINUTES = 30;
const MAX_DEBOUNCE_MINUTES = 1440;

const DEFAULT_CONFIG = Object.freeze({
    enabled: false,
    provider: 'ntfy',
    ...Object.fromEntries(Object.entries(PROVIDERS).map(([name, provider]) => [name, provider.defaults])),
    triggers: {
        upstreamOffline: true,
        upstreamOnline: true,
        certExpiring: true,
        apiTokenExpiring: true,
        updateAvailable: true,
        // Need route checks on (Metrics page), so they start off
        routeOffline: false,
        routeOnline: false,
        authentication: false,
        configurationChange: false,
    },
    debounceMinutes: DEFAULT_DEBOUNCE_MINUTES,
    // Per-event title, message and priority in place of the defaults
    overrides: {},
});

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

// Every field present and of the type its readers expect, whatever was stored
// or submitted.
function normalize(input) {
    const value = isObject(input) ? input : {};
    const config = {
        enabled: value.enabled === true,
        provider: Object.hasOwn(PROVIDERS, value.provider) ? value.provider : DEFAULT_CONFIG.provider,
        triggers: Object.fromEntries(Object.entries(DEFAULT_CONFIG.triggers).map(([trigger, fallback]) => [
            trigger, typeof value.triggers?.[trigger] === 'boolean' ? value.triggers[trigger] : fallback,
        ])),
        debounceMinutes: Math.min(MAX_DEBOUNCE_MINUTES, Math.max(1, Math.round(Number(value.debounceMinutes)) || DEFAULT_DEBOUNCE_MINUTES)),
        overrides: usableOverrides(value.overrides),
    };
    for (const name of Object.keys(PROVIDERS)) {
        config[name] = { ...DEFAULT_CONFIG[name], ...(isObject(value[name]) ? value[name] : {}) };
    }
    return config;
}

// A stored override that can't be used falls back to the default rather than
// stopping notifications.
function parse(stored) {
    const problems = overrideProblems(stored?.overrides);
    if (problems.length) {
        logger.warn('Ignoring invalid notification overrides', { problems });
    }
    return normalize(stored);
}

const store = createJsonStore(CONFIG_PATH, { parse });
const listeners = new Set();

export function loadNotificationConfig() {
    return store.load();
}

export function getNotificationConfig() {
    return store.get();
}

export async function saveNotificationConfig(input) {
    const problems = overrideProblems(input?.overrides);
    if (problems.length) {
        throw new AppError('VALIDATION_FAILED', { context: { field: 'overrides', problems } });
    }
    const config = await store.set(normalize(input));
    logger.info('Notifications config updated', { provider: config.provider, enabled: config.enabled });
    for (const listener of listeners) {
        listener(config);
    }
    return config;
}

export function onNotificationConfigChange(listener) {
    listeners.add(listener);
}

export function debounceMs(config) {
    return config.debounceMinutes * 60_000;
}
