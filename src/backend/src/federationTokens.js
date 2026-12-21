import { createJsonStore } from './jsonFile.js';

const FEDERATION_TOKENS_PATH = process.env.FEDERATION_TOKENS_PATH || '/etc/caddy-ui/federation-tokens.json';
const TOKEN_PATTERN = /^cui_[A-Za-z0-9_-]{43}$/;

function parse(parsed) {
    if (parsed === undefined) {
        return {};
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
    }
    // Keep only entries with valid token format
    const tokens = {};
    for (const [id, token] of Object.entries(parsed)) {
        if (typeof token === 'string' && TOKEN_PATTERN.test(token)) {
            tokens[id] = token;
        }
    }
    return tokens;
}

const store = createJsonStore(FEDERATION_TOKENS_PATH, {
    parse,
    serialize: tokens => tokens,
});

export function loadFederationTokens() {
    return store.load();
}

export function getFederationToken(instanceId) {
    return store.get()[instanceId] || null;
}

export async function setFederationToken(instanceId, token) {
    if (!TOKEN_PATTERN.test(token)) {
        throw new Error(`Invalid federation token format: must match ${TOKEN_PATTERN}`);
    }
    await store.update(tokens => {
        tokens[instanceId] = token;
    });
}

export async function removeFederationToken(instanceId) {
    await store.update(tokens => {
        delete tokens[instanceId];
    });
}
