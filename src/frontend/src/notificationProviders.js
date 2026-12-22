// Where notifications can be sent, in menu order, and the settings each one
// needs. `name` is a product name, untranslated; the custom webhook is
// described instead. A field with `options` is a menu.
export const NOTIFICATION_PROVIDERS = {
    ntfy: {
        name: 'ntfy',
        fields: [{ key: 'url', labelKey: 'notifications.ntfyTopicUrl', type: 'url', placeholder: 'https://ntfy.sh/my-caddy-alerts' }],
    },
    discord: {
        name: 'Discord',
        fields: [{ key: 'webhookUrl', labelKey: 'notifications.discordWebhookUrl', type: 'url', placeholder: 'https://discord.com/api/webhooks/...' }],
        hintKey: 'notifications.discordHint',
    },
    slack: {
        name: 'Slack',
        fields: [{ key: 'webhookUrl', labelKey: 'notifications.slackWebhookUrl', type: 'url', placeholder: 'https://hooks.slack.com/services/T.../B.../...' }],
        hintKey: 'notifications.slackHint',
    },
    pushover: {
        name: 'Pushover',
        fields: [
            { key: 'userKey', labelKey: 'notifications.userKey', type: 'text', placeholderKey: 'notifications.userKeyPlaceholder' },
            { key: 'apiToken', labelKey: 'notifications.apiToken', type: 'text', placeholderKey: 'notifications.apiTokenPlaceholder' },
        ],
        hintKey: 'notifications.pushoverHint',
    },
    gotify: {
        name: 'Gotify',
        fields: [
            { key: 'url', labelKey: 'notifications.gotifyServerUrl', type: 'url', placeholder: 'https://gotify.example.com' },
            { key: 'appToken', labelKey: 'notifications.appToken', type: 'text', placeholderKey: 'notifications.appTokenPlaceholder' },
        ],
        hintKey: 'notifications.gotifyHint',
    },
    custom: {
        nameKey: 'notifications.customWebhook',
        fields: [
            { key: 'url', labelKey: 'notifications.webhookUrl', type: 'url', placeholder: 'https://hooks.example.com/notify' },
            { key: 'method', labelKey: 'notifications.httpMethod', options: ['POST', 'PUT'] },
        ],
    },
};
