// Notification policy is intentionally separate from diagnostics:
// recording an error never implies showing a toast.
export const MAX_VISIBLE_TOASTS = 4;
const TOAST_DURATION_MS = 6000;

// Framework-independent store so duplicate suppression, recovery and timer
// behavior can be tested without rendering React.
export function createNotificationCenter() {
    let toasts = [];
    let sequence = 0;
    const incidents = new Set();
    const timers = new Map();
    const listeners = new Set();

    const publish = () => {
        for (const listener of listeners) {
            listener();
        }
    };
    const cancelToastTimer = id => {
        if (timers.has(id)) {
            clearTimeout(timers.get(id));
            timers.delete(id);
        }
    };
    const dismiss = id => {
        if (!toasts.some(t => t.id === id)) {
            return;
        }
        toasts = toasts.filter(t => t.id !== id);
        cancelToastTimer(id);
        publish();
    };

    // `incidentKey` names a continuing incident, shown once until it recovers.
    // Without one, the toast is about a single user action. Correlation IDs are
    // intentionally NOT part of deduplication.
    function notify(msg, type = 'info', diagnostic = null, incidentKey = null) {
        if (incidentKey) {
            if (incidents.has(incidentKey)) {
                return false;
            }
            incidents.add(incidentKey);
        }
        const toast = {
            id: String(++sequence), msg, type,
            code: diagnostic?.code || diagnostic?.warningCode || null,
            requestId: diagnostic?.requestId || null,
            incidentKey,
        };
        toasts = [...toasts, toast];
        if (toasts.length > MAX_VISIBLE_TOASTS) {
            const removed = toasts.slice(0, toasts.length - MAX_VISIBLE_TOASTS);
            toasts = toasts.slice(-MAX_VISIBLE_TOASTS);
            for (const old of removed) {
                cancelToastTimer(old.id);
            }
        }
        timers.set(toast.id, setTimeout(() => dismiss(toast.id), TOAST_DURATION_MS));
        publish();
        return true;
    }

    // Recovery rearms a state incident for future failures. No success toast
    // is emitted by default; the page's own status indicator remains authoritative.
    function recover(key) {
        if (!incidents.delete(key)) {
            return false;
        }
        const removed = toasts.filter(t => t.incidentKey === key);
        if (removed.length) {
            toasts = toasts.filter(t => t.incidentKey !== key);
            for (const toast of removed) {
                cancelToastTimer(toast.id);
            }
            publish();
        }
        return true;
    }

    // Switching instances invalidates incident state, not user action toasts.
    function clearStates() {
        incidents.clear();
        const removed = toasts.filter(t => t.incidentKey);
        if (!removed.length) {
            return;
        }
        toasts = toasts.filter(t => !t.incidentKey);
        for (const toast of removed) {
            cancelToastTimer(toast.id);
        }
        publish();
    }

    function reset() {
        incidents.clear();
        for (const id of timers.keys()) {
            cancelToastTimer(id);
        }
        toasts = [];
        publish();
    }

    return {
        notify,
        recover,
        clearStates,
        reset,
        getSnapshot: () => toasts,
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}
