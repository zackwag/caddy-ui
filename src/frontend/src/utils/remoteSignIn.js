import { apiFetch } from "./api.js";

// Sends the browser to the remote caddy/ui, where the administrator signs in and approves this one.
export async function signInToRemote(instanceId) {
    const { url } = await apiFetch("/federation/authorize", { method: "POST", json: { instance: instanceId } });
    window.location.assign(url);
}
