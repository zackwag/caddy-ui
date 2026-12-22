import { Router } from 'express';
import { changeResultFields } from '../caddyfileChange.js';
import { disableMaintenance, enableMaintenance, getMaintenanceState } from '../maintenance.js';

const router = Router();

router.get('/maintenance', async (req, res) => {
    res.json(getMaintenanceState(req.instance.id));
});

router.post('/caddyfile/:domain/maintenance', async (req, res) => {
    const { domain } = req.params;
    const result = await enableMaintenance(req.instance, domain, req.actor);
    res.json({ ok: true, domain, ...changeResultFields(result) });
});

router.delete('/caddyfile/:domain/maintenance', async (req, res) => {
    const { domain } = req.params;
    const result = await disableMaintenance(req.instance, domain, req.actor);
    res.json({ ok: true, domain, ...changeResultFields(result) });
});

export default router;
