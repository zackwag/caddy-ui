import { Router } from 'express';
import { caddyGet, isCaddyOnline } from '../caddy.js';
import { discoverCaddyContainers } from '../dockerDiscovery.js';
import { audited } from '../auditLog.js';
import { addInstance, generateId, getInstances, isRemoteInstance, removeInstance, serverIdsFromConfig, updateInstance } from '../instances.js';
import { getFederationToken, setFederationToken } from '../federationTokens.js';
import { federationFetch, resolveBackendDestination } from '../federationTransport.js';
import { AppError, asAppError } from '../AppError.js';
import { validateUrl } from '../validation.js';

const router = Router();

// The sidebar polls every instance's status together: one slow remote mustn't hold up the rest.
const REMOTE_STATUS_TIMEOUT_MS = 3000;

// Refuses a backend URL that leads back to this backend. A remote that can't
// be reached is still accepted: it may be offline while it's being enrolled.
async function checkRemoteDestination(backendUrl) {
    await resolveBackendDestination(backendUrl);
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

// GET /api/instances/status -- online/offline for each instance
router.get('/status', async (req, res) => {
    res.json(await Promise.all(getInstances().map(async (instance) => {
        const remote = isRemoteInstance(instance);
        let online;
        if (remote) {
            const token = getFederationToken(instance.id);
            if (!token) {
                online = false;
            } else {
                // An authenticated read of the remote's Caddy, so a revoked token or a
                // stopped Caddy shows offline rather than just a reachable backend.
                try {
                    const response = await federationFetch(instance.backendUrl, '/status', { token, remoteInstanceId: instance.remoteInstanceId || undefined, signal: AbortSignal.timeout(REMOTE_STATUS_TIMEOUT_MS) });
                    online = response.ok && (await response.json()).online === true;
                } catch {
                    online = false;
                }
            }
        } else {
            online = await isCaddyOnline(instance.adminUrl);
        }
        return { id: instance.id, online, remote };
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
    const registered = new Set(getInstances().map(i => i.containerName));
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

// POST /api/instances
router.post('/', async (req, res) => {
    const { name, adminUrl, configPath, logPath, logSource, dataPath, containerName, serverName, envPath, backendUrl, remoteInstanceId, federationToken } = req.body;
    if (!name || typeof name !== 'string') {
        throw new AppError('VALIDATION_FAILED', { context: { field: 'name' } });
    }
    if (backendUrl) {
        await checkRemoteDestination(backendUrl);
    }
    const id = generateId(name);
    let instance;
    try {
        instance = await audited(req, { action: 'instance.add', instanceId: id, instanceName: name }, () => addInstance({
            id,
            name,
            adminUrl,
            configPath: configPath || undefined,
            logPath: logPath || undefined,
            logSource: logSource || undefined,
            dataPath: dataPath || undefined,
            containerName,
            serverName,
            envPath,
            backendUrl: backendUrl || undefined,
            remoteInstanceId: remoteInstanceId || undefined,
        }));
        if (federationToken && instance.backendUrl) {
            await setFederationToken(instance.id, federationToken);
        }
    } catch (err) {
        throw asAppError(err, 'INSTANCE_SAVE_FAILED');
    }
    res.status(201).json(instance);
});

// PUT /api/instances/:id
router.put('/:id', async (req, res) => {
    const { id } = req.params;
    const { name, adminUrl, configPath, logPath, logSource, dataPath, containerName, serverName, envPath, backendUrl, remoteInstanceId, federationToken } = req.body;
    if (backendUrl) {
        await checkRemoteDestination(backendUrl);
    }
    const raw = Object.fromEntries(
        Object.entries({ name, adminUrl, configPath, logPath, logSource, dataPath, containerName, serverName, envPath, backendUrl, remoteInstanceId })
            .filter(([, v]) => v !== undefined)
    );
    let instance;
    try {
        instance = await audited(req, { action: 'instance.edit', instanceId: id, details: { fields: Object.keys(raw) } }, () => updateInstance(id, raw));
    } catch (err) {
        throw asAppError(err, 'INSTANCE_SAVE_FAILED', { instanceId: id });
    }
    if (federationToken && instance.backendUrl) {
        await setFederationToken(id, federationToken);
    }
    res.json(instance);
});

// DELETE /api/instances/:id
router.delete('/:id', async (req, res) => {
    const { id } = req.params;
    const instanceName = getInstances().find(instance => instance.id === id)?.name;
    try {
        await audited(req, { action: 'instance.remove', instanceId: id, instanceName }, () => removeInstance(id));
    } catch (err) {
        throw asAppError(err, 'INSTANCE_REMOVE_FAILED', { instanceId: id });
    }
    res.json({ ok: true });
});

export default router;
