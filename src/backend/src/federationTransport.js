import { randomBytes } from 'crypto';
import { isIP } from 'net';
import { promises as dns } from 'dns';
import { AppError } from './AppError.js';
import { isBlockedAddress } from './webhookTransport.js';

const TIMEOUT_MS = 10_000;

// Marks this backend's outbound federation requests, so a backend can refuse
// one that comes back to it (a loop) or arrives already federated (a chain).
export const FEDERATION_HEADER = 'X-Caddy-UI-Federation';
export const BACKEND_ID = randomBytes(16).toString('hex');

// Without a regex: /\/+$/ backtracks on a long run of slashes in an entered URL.
function withoutTrailingSlashes(value) {
    let end = value.length;
    while (end > 0 && value[end - 1] === '/') {
        end--;
    }
    return value.slice(0, end);
}

export async function resolveBackendDestination(rawUrl) {
    let url;
    try {
        url = new URL(rawUrl);
    } catch {
        throw new AppError('REMOTE_UNAVAILABLE', { message: `Invalid backend URL: ${rawUrl}` });
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new AppError('REMOTE_UNAVAILABLE', { message: 'Backend URL must use http or https' });
    }
    url.username = '';
    url.password = '';
    url.hash = '';

    const host = url.hostname.toLowerCase().replace(/^\[(.*)\]$/, '$1');
    if (host === 'localhost' || host.endsWith('.localhost') || host === 'metadata.google.internal') {
        throw new AppError('REMOTE_UNAVAILABLE', { message: `Backend URL host is blocked: ${host}` });
    }

    const literal = isIP(host);
    let records;
    try {
        records = literal
            ? [{ address: host, family: literal }]
            : await dns.lookup(host, { all: true, verbatim: true });
    } catch (cause) {
        throw new AppError('REMOTE_UNAVAILABLE', { cause, message: `Backend URL host does not resolve: ${host}` });
    }
    if (!records.length) {
        throw new AppError('REMOTE_UNAVAILABLE', { message: `Backend URL host does not resolve: ${host}` });
    }
    if (records.some(record => isBlockedAddress(record.address))) {
        throw new AppError('REMOTE_UNAVAILABLE', { message: `Backend URL resolves to a blocked address: ${host}` });
    }

    return { url: withoutTrailingSlashes(url.href), address: records[0].address, family: records[0].family };
}

export async function federationFetch(backendUrl, path, { method = 'GET', headers = {}, body, token, remoteInstanceId, signal, _skipSsrfCheck } = {}) {
    // SSRF check on every request (guards against DNS rebinding since enrollment).
    // _skipSsrfCheck is for tests only — production callers never pass it.
    if (!_skipSsrfCheck) {
        await resolveBackendDestination(backendUrl);
    }
    const url = `${withoutTrailingSlashes(backendUrl)}/api${path}`;
    const fetchHeaders = {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
        [FEDERATION_HEADER]: BACKEND_ID,
    };
    if (remoteInstanceId) {
        fetchHeaders['X-Instance-Id'] = remoteInstanceId;
    }
    // The timeout covers the response headers only: a log stream's body stays open.
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(new DOMException('Remote backend timed out', 'TimeoutError')), TIMEOUT_MS);
    try {
        const response = await fetch(url, {
            method,
            headers: fetchHeaders,
            body,
            signal: signal ?? timeout.signal,
        });
        if (response.status === 401 || response.status === 403) {
            throw new AppError('REMOTE_AUTH_FAILED', {
                message: `Remote backend returned ${response.status}`,
                context: { status: response.status },
            });
        }
        return response;
    } catch (error) {
        if (error instanceof AppError) {
            throw error;
        }
        throw new AppError('REMOTE_UNAVAILABLE', {
            cause: error,
            message: `Could not reach remote backend: ${error.message}`,
        });
    } finally {
        clearTimeout(timer);
    }
}
