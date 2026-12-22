import { resolve } from 'path';

const ALLOWED_PATH_PREFIXES = ['/etc/', '/var/', '/data/', '/opt/', '/tmp/', '/home/'];

// Without a regex: /\/+$/ backtracks on a long run of slashes in an entered URL.
export function withoutTrailingSlashes(value) {
    let end = value.length;
    while (end > 0 && value[end - 1] === '/') {
        end--;
    }
    return value.slice(0, end);
}

export function validateUrl(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error(`Invalid URL: ${url}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('URL must use http or https');
    }
    // URL.href always ends a bare origin with "/", and callers append paths
    // like "/config/" -- drop it so requests don't go to "//config/"
    return withoutTrailingSlashes(parsed.href);
}

export function validatePath(p) {
    if (typeof p !== 'string' || !p.startsWith('/')) {
        throw new Error('Path must be absolute');
    }
    if (p.includes('\0')) {
        throw new Error('Path contains null byte');
    }
    const resolved = resolve(p);
    if (!ALLOWED_PATH_PREFIXES.some(prefix => resolved.startsWith(prefix))) {
        throw new Error(`Path must be under one of: ${ALLOWED_PATH_PREFIXES.join(', ')}`);
    }
    return resolved;
}

// A container or server name with anything that can't be part of one removed.
export function sanitizeName(name) {
    return String(name).replace(/[^a-zA-Z0-9._-]/g, '');
}
