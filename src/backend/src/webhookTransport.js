import http from 'http';
import https from 'https';
import { AppError } from './AppError.js';
import { BlockedDestinationError, resolveOutboundDestination } from './outboundDestination.js';

const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const ERROR_SNIPPET_CHARS = 200;

async function resolveWebhookDestination(rawUrl) {
    try {
        return await resolveOutboundDestination(rawUrl);
    } catch (error) {
        if (error instanceof BlockedDestinationError) {
            throw new AppError('WEBHOOK_DESTINATION_BLOCKED', { cause: error, message: error.message, context: { host: error.host } });
        }
        throw error;
    }
}

// Stop awaiting slow DNS on timeout. The OS lookup may still finish, but it
// cannot continue delivery; both late resolution and rejection remain handled.
function withSignal(promise, signal) {
    return new Promise((resolve, reject) => {
        const cleanup = () => signal.removeEventListener('abort', onAbort);
        const onAbort = () => {
            cleanup();
            reject(signal.reason);
        };
        signal.addEventListener('abort', onAbort, { once: true });
        Promise.resolve(promise).then(
            value => {
                cleanup();
                resolve(value);
            },
            error => {
                cleanup();
                reject(error);
            },
        );
        if (signal.aborted) {
            onAbort();
        }
    });
}

/**
 * Send one webhook request. The host is resolved and checked once, and the connection
 * uses only the checked answers, so a DNS change between the two cannot redirect it.
 * Address fallback happens while establishing a socket, never by retrying a POST.
 */
export async function sendWebhook(rawUrl, { name, method = 'POST', headers = {}, body = '' }, {
    resolveDestination = resolveWebhookDestination,
    timeoutMs = TIMEOUT_MS,
} = {}) {
    // One wall-clock budget covers DNS, connection fallback, TLS and response data.
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(new Error(`${name} request timed out`)), timeoutMs);
    try {
        const { url, addresses } = await withSignal(resolveDestination(rawUrl), signal);
        signal.throwIfAborted();
        const client = url.protocol === 'https:' ? https : http;
        const payload = Buffer.from(body);

        await withSignal(new Promise((resolve, reject) => {
            const request = client.request(url, {
                method,
                headers: { ...headers, 'Content-Length': payload.length },
                // A fresh socket and a lookup pinned to the checked answers. The URL still
                // supplies the Host header, TLS server name and certificate verification.
                agent: false,
                signal,
                family: 0,
                autoSelectFamily: true,
                lookup: (_host, options, callback) => {
                    if (options.all) {
                        callback(null, addresses);
                    } else {
                        callback(null, addresses[0].address, addresses[0].family);
                    }
                },
            }, response => {
                const chunks = [];
                let size = 0;
                response.on('error', reject);
                response.on('data', chunk => {
                    size += chunk.length;
                    if (size > MAX_RESPONSE_BYTES) {
                        request.destroy(new Error(`${name} response exceeds size limit`));
                    } else {
                        chunks.push(chunk);
                    }
                });
                response.on('end', () => {
                    const status = response.statusCode;
                    if (status >= 200 && status < 300) {
                        resolve();
                    } else if (status >= 300 && status < 400) {
                        reject(new Error(`${name} responded ${status}; redirects are not followed, so configure the final URL`));
                    } else {
                        reject(new Error(`${name} responded ${status}: ${Buffer.concat(chunks).toString('utf8').slice(0, ERROR_SNIPPET_CHARS)}`));
                    }
                });
            });
            request.on('error', reject);
            request.end(payload);
        }), signal);
    } catch (error) {
        if (signal.aborted) {
            throw signal.reason;
        }
        throw error;
    } finally {
        clearTimeout(timer);
    }
}
