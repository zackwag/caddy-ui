import js from '@eslint/js';
import globals from 'globals';

// The notification boundary: producers describe an event with its variables,
// notificationEvents.js words it, and notificationDelivery.js sends it. Only
// these modules may cross it, so no producer sends wording of its own.
// shortcut: dynamic import() isn't checked; nothing uses it for these modules.
const NOTIFICATION_BOUNDARY = {
    send: {
        group: ['**/notificationDelivery.js'], importNames: ['sendNotification'],
        message: 'Send notifications through notifications.js, which renders the event first.',
    },
    render: {
        group: ['**/notificationEvents.js'], importNames: ['renderNotification', 'renderTemplate'],
        message: 'Render notifications in notifications.js; producers pass an event id and its variables.',
    },
    transport: {
        group: ['**/webhookTransport.js'], importNames: ['sendWebhook'],
        message: 'Deliver through a provider in notificationDelivery.js.',
    },
};
const restrictImports = (...names) => ['error', { patterns: names.map(name => NOTIFICATION_BOUNDARY[name]) }];

export default [
    js.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            globals: globals.node,
        },
        rules: {
            'no-unused-vars': ['error', { args: 'none' }],
            curly: ['error', 'all'],
            'no-empty': ['error', { allowEmptyCatch: true }],
        },
    },
    {
        files: ['src/**/*.js'],
        rules: { 'no-restricted-imports': restrictImports('send', 'render', 'transport') },
    },
    {
        // Notification delivery: event subscribers and the test notification
        files: ['src/notifications.js', 'src/routes/notifications.js'],
        rules: { 'no-restricted-imports': restrictImports('transport') },
    },
    {
        files: ['src/notificationDelivery.js'],
        rules: { 'no-restricted-imports': restrictImports('send', 'render') },
    },
];
