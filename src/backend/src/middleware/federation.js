import { Readable } from 'node:stream';
import { isRemoteInstance } from '../instances.js';
import { remoteSessions } from '../remoteSessions.js';
import { FEDERATION_HEADER } from '../federationTransport.js';
import { AppError } from '../AppError.js';
import { browserSessionId } from './auth.js';

// What a route may read from the browser's request. The rest is this backend's
// own business, such as the session cookie.
const FORWARDED_REQUEST_HEADERS = ['content-type', 'accept', 'if-match'];

// Headers that should not be forwarded from the remote response. fetch has
// already decompressed the body, so its encoding and length no longer apply.
const NOT_FORWARDED = new Set([
    'connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer',
    'upgrade', 'proxy-authorization', 'proxy-authenticate',
    'content-encoding', 'content-length',
]);

function forwardHeaders(remoteHeaders, res) {
    for (const [key, value] of remoteHeaders) {
        if (!NOT_FORWARDED.has(key.toLowerCase())) {
            res.setHeader(key, value);
        }
    }
}

async function proxyToRemote(req, res) {
    // Relative to /api, with the query. req.path isn't: it's only relative
    // when the middleware is mounted on /api, not on a route such as /api/metrics.
    const path = req.originalUrl.replace(/^\/api(?=\/|\?|$)/, '');

    const fetchHeaders = Object.fromEntries(FORWARDED_REQUEST_HEADERS
        .filter(name => req.headers[name]).map(name => [name, req.headers[name]]));

    let body;
    if (!['GET', 'HEAD'].includes(req.method)) {
        if (typeof req.body === 'string') {
            body = req.body;
        } else if (req.body && typeof req.body === 'object') {
            body = JSON.stringify(req.body);
            fetchHeaders['content-type'] ??= 'application/json';
        }
    }

    const response = await remoteSessions.request(browserSessionId(req), req.instance, path, {
        method: req.method,
        headers: fetchHeaders,
        body,
    });

    res.status(response.status);
    forwardHeaders(response.headers, res);
    // An event stream sends nothing until its first line; the browser needs the headers now.
    res.flushHeaders();

    if (response.body) {
        const nodeStream = Readable.fromWeb(response.body);
        // Prevent uncaught error crash when the remote disconnects abnormally
        nodeStream.on('error', () => {
            if (!res.destroyed) {
                res.destroy();
            }
        });
        nodeStream.pipe(res);
        // Clean up if the client disconnects. The request itself closes once read.
        res.on('close', () => {
            nodeStream.destroy();
        });
    } else {
        res.end();
    }
}

export async function federationMiddleware(req, res, next) {
    if (!isRemoteInstance(req.instance)) {
        return next();
    }
    // A remote instance must be local on its own backend: forwarding twice could loop.
    if (req.get(FEDERATION_HEADER)) {
        throw new AppError('REMOTE_LOOP', { message: 'A federated request cannot be forwarded again' });
    }
    await proxyToRemote(req, res);
}
