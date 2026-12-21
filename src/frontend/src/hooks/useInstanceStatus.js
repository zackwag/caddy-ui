import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../utils/api.js";
import { STATUS_INTERVAL_MS, usePoll } from "./usePoll.js";

// Which instances are online, by id, polled while `enabled` (signed in). The
// app shell is its only owner, so the sidebar and the Instances page show one
// observation from one request. Returns the map, a refresh for changes to the
// instance list, and which remote instances this browser session must sign in
// to. Signing out clears it, and a response that arrives after that is dropped.
export function useInstanceStatus(enabled) {
    const [instanceStatus, setInstanceStatus] = useState({});
    const [signInRequired, setSignInRequired] = useState({});
    const active = useRef(enabled);

    useEffect(() => {
        active.current = enabled;
        if (!enabled) {
            return;
        }
        return () => {
            setInstanceStatus({});
            setSignInRequired({});
        };
    }, [enabled]);

    const refresh = useCallback(signal => apiFetch("/instances/status", { signal }).then(results => {
        if (active.current) {
            setInstanceStatus(Object.fromEntries(results.map(result => [result.id, result.online])));
            setSignInRequired(Object.fromEntries(results.map(result => [result.id, result.signInRequired === true])));
        }
    }).catch(() => { }), []);

    usePoll(enabled ? refresh : null, STATUS_INTERVAL_MS);

    return [instanceStatus, refresh, signInRequired];
}
