import { randomBytes } from 'crypto';
import { AppError } from './AppError.js';
import { resolveOutboundDestination } from './outboundDestination.js';

export const FEDERATION_TIMEOUT_MS = 10_000;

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

export async function checkBackendDestination(backendUrl) {
    try {
        await resolveOutboundDestination(backendUrl);
    } catch (cause) {
        throw new AppError('REMOTE_UNAVAILABLE', { cause, message: `Backend URL can't be used: ${cause.message}` });
    }
}

export async function federationFetch(backendUrl, path, { method = 'GET', headers = {}, body, token, remoteInstanceId, signal } = {}) {
    // On every request: what the host resolves to can change after enrollment.
    await checkBackendDestination(backendUrl);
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
    const timer = setTimeout(() => timeout.abort(new DOMException('Remote backend timed out', 'TimeoutError')), FEDERATION_TIMEOUT_MS);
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
