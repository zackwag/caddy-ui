import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../utils/api.js";
import { STATUS_INTERVAL_MS, usePoll } from "./usePoll.js";

// Which instances are online, by id, polled while `enabled` (signed in). The
// app shell is its only owner, so the sidebar and the Instances page show one
// observation from one request. Returns the map and a refresh for changes to
// the instance list. Signing out clears it, and a response that arrives after
// that is dropped.
export function useInstanceStatus(enabled) {
    const [instanceStatus, setInstanceStatus] = useState({});
    const active = useRef(enabled);

    useEffect(() => {
        active.current = enabled;
        if (!enabled) {
            return;
        }
        return () => setInstanceStatus({});
    }, [enabled]);

    const refresh = useCallback(signal => apiFetch("/instances/status", { signal }).then(results => {
        if (active.current) {
            setInstanceStatus(Object.fromEntries(results.map(result => [result.id, result.online])));
        }
    }).catch(() => { }), []);

    usePoll(enabled ? refresh : null, STATUS_INTERVAL_MS);

    return [instanceStatus, refresh];
}
