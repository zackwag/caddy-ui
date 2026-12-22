import { Router } from 'express';
import { AppError, asAppError, errorChain, publicError } from '../AppError.js';
import { changeResultFields, readCaddyfile, saveCaddyfileChange } from '../caddyfileChange.js';
import { parseLogConfig, updateLogConfig, validateLogConfig } from '../caddyfileLogging.js';
import { validateCaddyfile } from '../caddyfileRuntime.js';
import { followCaddyLog, readCaddyLog } from '../caddyLog.js';
import { errorDefinition } from '../errorRegistry.js';
import { openEventStream } from '../eventStream.js';
import { isOwnRequest } from '../ownRequests.js';
import logger, { getRecentLogEntries, subscribeToLogs } from '../logger.js';

const router = Router();
const appLogsRouter = Router();
const TAIL_LINES = 200;
// How far back a snapshot reads when it hides caddy/ui's own requests, which
// can be most of an idle Caddy's log.
const SCAN_LINES = 2000;

const excludesOwn = req => req.query.excludeOwn === 'true';

appLogsRouter.get('/', (req, res) => {
    res.json({ entries: getRecentLogEntries(TAIL_LINES) });
});

appLogsRouter.get('/stream', (req, res) => {
    const send = openEventStream(res, () => unsubscribe());
    const unsubscribe = subscribeToLogs(entry => send({ entry }));
});

router.get('/config', async (req, res) => {
    const content = await readCaddyfile(req.instance);
    try {
        res.json(parseLogConfig(content));
    } catch (cause) {
        throw asAppError(cause, 'LOG_CONFIG_PARSE_FAILED', { instanceId: req.instance.id, configPath: req.instance.configPath });
    }
});

router.put('/config', async (req, res) => {
    const config = req.body;
    validateLogConfig(config);
    logger.info('Log config update requested', { enabled: config.enabled });
    let result;
    try {
        result = await saveCaddyfileChange(req.instance, async previous => {
            let updated;
            try {
                updated = updateLogConfig(previous, config);
            } catch (cause) {
                // The scanner couldn't structure the current file
                if (!(cause instanceof SyntaxError)) {
                    throw cause;
                }
                throw new AppError('LOG_CONFIG_PARSE_FAILED', { cause, context: { instanceId: req.instance.id } });
            }
            try {
                await validateCaddyfile(updated, req.instance);
            } catch (cause) {
                throw new AppError('CADDYFILE_VALIDATION_FAILED', { cause });
            }
            return updated;
        }, { actor: req.actor, action: 'logs.configure' });
    } catch (err) {
        throw asAppError(err, 'CADDYFILE_WRITE_FAILED', { instanceId: req.instance.id });
    }
    logger.info('Log config saved and reloaded');
    res.json({ ok: true, message: 'Log config saved and reloaded', ...changeResultFields(result) });
});

router.get('/', async (req, res) => {
    const { logPath, logSource } = req.instance;
    let lines = await readCaddyLog(req.instance, excludesOwn(req) ? SCAN_LINES : TAIL_LINES);
    if (excludesOwn(req)) {
        lines = lines.filter(line => !isOwnRequest(line)).slice(-TAIL_LINES);
    }
    res.json({ lines, ...(logSource === 'container' ? {} : { path: logPath }) });
});

router.get('/stream', (req, res) => {
    const excludeOwn = excludesOwn(req);
    let stop;
    const send = openEventStream(res, () => stop?.());
    stop = followCaddyLog(req.instance, {
        onLine: line => {
            if (!excludeOwn || !isOwnRequest(line)) {
                send({ line });
            }
        },
        onEnd: error => {
            if (res.destroyed || res.writableEnded) {
                return;
            }
            if (error) {
                logger[errorDefinition(error.code).level]('Caddy log stream failed', {
                    requestId: req.diagnosticId, code: error.code, causes: errorChain(error),
                });
                send({ ...publicError(error), requestId: req.diagnosticId });
            }
            res.end();
        },
    });
});

export default router;
export { appLogsRouter };
