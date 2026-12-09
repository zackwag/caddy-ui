import { Router } from 'express';
import { audited } from '../auditLog.js';
import { AppError, asAppError } from '../AppError.js';
import { sendFailure } from '../errorReporting.js';
import { getNotificationConfig, saveNotificationConfig } from '../notificationConfig.js';
import { sendNotification } from '../notificationDelivery.js';
import { NOTIFICATION_EVENTS, PRIORITIES, TEMPLATE_LIMITS, previewNotification, renderNotification } from '../notificationEvents.js';

const router = Router();

router.get('/config', (req, res) => {
    res.json(getNotificationConfig());
});

// What each event sends by default and accepts, for the template editor
router.get('/events', (req, res) => {
    res.json({ events: NOTIFICATION_EVENTS, priorities: PRIORITIES, limits: TEMPLATE_LIMITS });
});

// A template rendered with sample data, with any reason it couldn't be saved
router.post('/preview', (req, res) => {
    const event = req.body?.event;
    if (typeof event !== 'string' || !Object.hasOwn(NOTIFICATION_EVENTS, event)) {
        throw new AppError('VALIDATION_FAILED', { context: { field: 'event' } });
    }
    res.json(previewNotification(event, req.body.override));
});

router.put('/config', async (req, res) => {
    // Destinations, credentials and template text stay out of the audit log.
    const describe = ({ enabled, provider, triggers, overrides }) => ({
        enabled, provider, triggers: Object.keys(triggers).filter(trigger => triggers[trigger]), overrides: Object.keys(overrides),
    });
    try {
        res.json(await audited(req, { action: 'notifications.configure', details: describe }, () => saveNotificationConfig(req.body)));
    } catch (err) {
        // Which overrides are unusable and why, so the editor can point at them
        if (err.context?.problems) {
            return sendFailure(res, err, { errors: err.context.problems });
        }
        throw err;
    }
});

router.post('/test', async (req, res) => {
    const config = getNotificationConfig();
    if (!config.enabled) {
        throw new AppError('VALIDATION_FAILED', { context: { field: 'enabled' } });
    }
    try {
        await sendNotification(config, renderNotification('test', {}, config.overrides));
    } catch (err) {
        // The cause, including the destination's response, goes to the logs only.
        throw asAppError(err, 'NOTIFICATION_SEND_FAILED');
    }
    res.json({ ok: true, message: 'Test notification sent' });
});

export default router;
