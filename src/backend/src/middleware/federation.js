import { Readable } from 'node:stream';
import { isRemoteInstance } from '../instances.js';
import { centralSessionId, remoteSessions } from '../remoteSessions.js';
import { FEDERATION_HEADER, federationFetch } from '../federationTransport.js';
import { AppError } from '../AppError.js';

// Headers that should not be forwarded from the remote response.
const HOP_BY_HOP = new Set([
    'connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer',
    'upgrade', 'proxy-authorization', 'proxy-authenticate',
]);

function forwardHeaders(remoteHeaders, res) {
    for (const [key, value] of remoteHeaders) {
        if (!HOP_BY_HOP.has(key.toLowerCase())) {
            res.setHeader(key, value);
        }
    }
}

async function proxyToRemote(req, res, token) {
    // Relative to /api, with the query. req.path isn't: it's only relative
    // when the middleware is mounted on /api, not on a route such as /api/metrics.
    const path = req.originalUrl.replace(/^\/api(?=\/|\?|$)/, '');

    const fetchHeaders = {};
    if (req.headers['content-type']) {
        fetchHeaders['Content-Type'] = req.headers['content-type'];
    }
    if (req.headers.accept) {
        fetchHeaders.Accept = req.headers.accept;
    }

    // Build the body for non-GET/HEAD
    let body;
    if (!['GET', 'HEAD'].includes(req.method)) {
        if (typeof req.body === 'string') {
            body = req.body;
        } else if (req.body && typeof req.body === 'object') {
            body = JSON.stringify(req.body);
            fetchHeaders['Content-Type'] ??= 'application/json';
        }
    }

    const response = await federationFetch(req.instance.backendUrl, path, {
        method: req.method,
        headers: fetchHeaders,
        body,
        token,
        remoteInstanceId: req.instance.remoteInstanceId || undefined,
    });

    res.status(response.status);
    forwardHeaders(response.headers, res);
    // An event stream sends nothing until its first line; the browser needs the headers now.
    res.flushHeaders();

    // Pipe the body — works for both JSON and SSE streams.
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

export function federationMiddleware(req, res, next) {
    if (!isRemoteInstance(req.instance)) {
        return next();
    }
    // A remote instance must be local on its own backend: forwarding twice could loop.
    if (req.get(FEDERATION_HEADER)) {
        return next(new AppError('REMOTE_LOOP', { message: 'A federated request cannot be forwarded again' }));
    }
    const sessionId = centralSessionId(req);
    const token = sessionId && remoteSessions.token(sessionId, req.instance);
    if (!token) {
        return next(new AppError('REMOTE_SIGN_IN_REQUIRED', { context: { instanceId: req.instance.id } }));
    }
    proxyToRemote(req, res, token).catch(error => {
        // The remote ended the session: it expired, or was revoked there.
        if (error.code === 'REMOTE_AUTH_FAILED' && error.context?.status === 401) {
            remoteSessions.forget(sessionId, req.instance.id);
            return next(new AppError('REMOTE_SIGN_IN_REQUIRED', { cause: error, context: { instanceId: req.instance.id } }));
        }
        next(error);
    });
}
