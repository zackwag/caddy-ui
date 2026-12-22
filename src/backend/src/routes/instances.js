import { Router } from 'express';
import { caddyGet, isCaddyOnline } from '../caddy.js';
import { discoverCaddyContainers } from '../dockerDiscovery.js';
import { audited } from '../auditLog.js';
import { addInstance, findInstance, generateId, getInstances, getLocalInstances, isRemoteInstance, removeInstance, updateInstance } from '../instances.js';
import { browserSessionId } from '../middleware/auth.js';
import { remoteSessions } from '../remoteSessions.js';
import { checkBackendDestination, federationFetch } from '../federationTransport.js';
import { AppError, asAppError } from '../AppError.js';
import { validateUrl } from '../validation.js';
import { serverIdsFromConfig } from '../routeConfig.js';

const router = Router();

// The sidebar polls every instance's status together: one slow remote mustn't hold up the rest.
const REMOTE_STATUS_TIMEOUT_MS = 3000;

// Refuses a backend URL that leads back to this backend. A remote that can't
// be reached is still accepted: it may be offline while it's being enrolled.
async function checkRemoteDestination(backendUrl) {
    await checkBackendDestination(backendUrl);
    let response;
    try {
        response = await federationFetch(backendUrl, '/version', { signal: AbortSignal.timeout(REMOTE_STATUS_TIMEOUT_MS) });
    } catch {
        return;
    }
    if (response.status === 508) {
        throw new AppError('REMOTE_LOOP', { context: { field: 'backendUrl' } });
    }
}

// GET /api/instances
router.get('/', (req, res) => {
    res.json(getInstances());
});

// GET /api/instances/status -- online/offline for each instance. A remote this
// browser session hasn't signed in to, or whose session ended, needs a sign-in.
router.get('/status', async (req, res) => {
    const sessionId = browserSessionId(req);
    res.json(await Promise.all(getInstances().map(async (instance) => {
        if (!isRemoteInstance(instance)) {
            return { id: instance.id, online: await isCaddyOnline(instance.adminUrl), remote: false };
        }
        // An authenticated read of the remote's Caddy, so a stopped Caddy shows
        // offline rather than just a reachable backend.
        try {
            const response = await remoteSessions.request(sessionId, instance, '/status', { signal: AbortSignal.timeout(REMOTE_STATUS_TIMEOUT_MS) });
            return { id: instance.id, online: response.ok && (await response.json()).online === true, remote: true };
        } catch (error) {
            return { id: instance.id, online: false, remote: true, ...(error.code === 'REMOTE_SIGN_IN_REQUIRED' ? { signInRequired: true } : {}) };
        }
    })));
});

// GET /api/instances/discover -- find Caddy containers via Docker
router.get('/discover', async (req, res) => {
    let containers;
    try {
        containers = await discoverCaddyContainers();
    } catch (err) {
        throw asAppError(err, 'INSTANCE_DISCOVERY_FAILED');
    }
    const registered = new Set(getLocalInstances().map(i => i.containerName));
    res.json(containers.filter(c => !registered.has(c.containerName)));
});

// GET /api/instances/servers?adminUrl=... -- live HTTP server IDs, so the
// instance form can offer the real IDs (e.g. srv0) instead of free text
router.get('/servers', async (req, res) => {
    let adminUrl;
    try {
        adminUrl = validateUrl(req.query.adminUrl);
    } catch (cause) {
        throw new AppError('VALIDATION_FAILED', { cause, context: { field: 'adminUrl' } });
    }
    try {
        const servers = await caddyGet('/config/apps/http/servers', adminUrl);
        res.json(serverIdsFromConfig(servers));
    } catch (err) {
        throw asAppError(err, 'INSTANCE_CONNECTION_FAILED');
    }
});

const FIELDS = ['name', 'adminUrl', 'configPath', 'logPath', 'logSource', 'dataPath', 'containerName', 'serverName', 'envPath', 'backendUrl', 'remoteInstanceId'];

function instanceFields(body) {
    return Object.fromEntries(FIELDS.filter(field => body[field] !== undefined).map(field => [field, body[field]]));
}

// POST /api/instances
router.post('/', async (req, res) => {
    const fields = instanceFields(req.body);
    const { name, backendUrl } = fields;
    if (!name || typeof name !== 'string') {
        throw new AppError('VALIDATION_FAILED', { context: { field: 'name' } });
    }
    if (backendUrl) {
        await checkRemoteDestination(backendUrl);
    }
    const id = generateId(name);
    let instance;
    try {
        instance = await audited(req, { action: 'instance.add', instanceId: id, instanceName: name }, () => addInstance({ ...fields, id }));
    } catch (err) {
        throw asAppError(err, 'INSTANCE_SAVE_FAILED');
    }
    res.status(201).json(instance);
});

// PUT /api/instances/:id
router.put('/:id', async (req, res) => {
    const { id } = req.params;
    const fields = instanceFields(req.body);
    if (fields.backendUrl) {
        await checkRemoteDestination(fields.backendUrl);
    }
    let instance;
    try {
        instance = await audited(req, { action: 'instance.edit', instanceId: id, details: { fields: Object.keys(fields) } }, () => updateInstance(id, fields));
    } catch (err) {
        throw asAppError(err, 'INSTANCE_SAVE_FAILED', { instanceId: id });
    }
    res.json(instance);
});

// DELETE /api/instances/:id
router.delete('/:id', async (req, res) => {
    const { id } = req.params;
    const instanceName = findInstance(id)?.name;
    try {
        await audited(req, { action: 'instance.remove', instanceId: id, instanceName }, () => removeInstance(id));
    } catch (err) {
        throw asAppError(err, 'INSTANCE_REMOVE_FAILED', { instanceId: id });
    }
    res.json({ ok: true });
});

export default router;
