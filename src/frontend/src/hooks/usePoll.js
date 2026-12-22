import { useEffect } from "react";

// How often views refresh what they show, and the connection status.
export const REFRESH_INTERVAL_MS = 30000;
export const STATUS_INTERVAL_MS = 15000;

// Calls `load` now and then every `ms`, or just once when `ms` is null, until
// it changes or the component unmounts, when the AbortSignal it's passed
// aborts. A null `load` does nothing.
export function usePoll(load, ms) {
    useEffect(() => {
        if (!load) {
            return;
        }
        const controller = new AbortController();
        load(controller.signal);
        const timer = ms === null ? null : setInterval(() => load(controller.signal), ms);
        return () => { clearInterval(timer); controller.abort(); };
    }, [load, ms]);
}

export const useLoad = load => usePoll(load, null);
