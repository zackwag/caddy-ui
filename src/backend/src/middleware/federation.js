import { Readable } from 'node:stream';
import { isRemoteInstance } from '../instances.js';
import { getFederationToken } from '../federationTokens.js';
import { federationFetch } from '../federationTransport.js';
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
    // Reconstruct the path relative to /api — req.path is already relative
    // to the mount point, so for /api/caddyfile it's /caddyfile.
    const search = req._parsedUrl?.search || '';
    const path = req.path + search;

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
        // Clean up if the client disconnects
        req.on('close', () => {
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
    const token = getFederationToken(req.instance.id);
    if (!token) {
        return next(new AppError('REMOTE_AUTH_FAILED', {
            message: 'No federation token configured for this remote instance',
        }));
    }
    proxyToRemote(req, res, token).catch(next);
}
