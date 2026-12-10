import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The lint rule in eslint.config.js that keeps notification wording and
// delivery behind notifications.js.
const eslint = new ESLint({ cwd: fileURLToPath(new URL('..', import.meta.url)) });
const violations = async (filePath, code) => (await eslint.lintText(code, { filePath }))[0].messages
    .filter(message => message.ruleId === 'no-restricted-imports').map(message => message.message);

describe('notification boundary', () => {
    it.each([
        ['sends its own wording', 'src/upstreamChecks.js', "import { sendNotification } from './notificationDelivery.js';"],
        ['renders an event itself', 'src/routes/instances.js', "import { renderNotification } from '../notificationEvents.js';"],
        ['renders a template itself', 'src/certificates.js', "import { renderTemplate } from './notificationEvents.js';"],
        ['bypasses the providers', 'src/notifications.js', "import { sendWebhook } from './webhookTransport.js';"],
        ['takes the whole delivery module', 'src/monitoring.js', "import * as delivery from './notificationDelivery.js';"],
        ['re-exports delivery', 'src/index.js', "export { sendNotification } from './notificationDelivery.js';"],
    ])('rejects a module that %s', async (_, filePath, code) => {
        expect(await violations(filePath, code)).toHaveLength(1);
    });

    it.each([
        ['notifications.js', 'src/notifications.js', "import { sendNotification } from './notificationDelivery.js';\nimport { renderNotification } from './notificationEvents.js';"],
        ['the test notification', 'src/routes/notifications.js', "import { sendNotification } from '../notificationDelivery.js';\nimport { renderNotification } from '../notificationEvents.js';"],
        ['provider adapters', 'src/notificationDelivery.js', "import { sendWebhook } from './webhookTransport.js';"],
        ['configuration reading the providers and validation', 'src/notificationConfig.js', "import { PROVIDERS } from './notificationDelivery.js';\nimport { overrideProblems } from './notificationEvents.js';"],
        ['the event definitions anywhere', 'src/monitoring.js', "import { NOTIFICATION_EVENTS } from './notificationEvents.js';"],
        ['tests', 'test/example.test.js', "import { sendNotification } from '../src/notificationDelivery.js';"],
    ])('allows %s', async (_, filePath, code) => {
        expect(await violations(filePath, code)).toEqual([]);
    });
});
