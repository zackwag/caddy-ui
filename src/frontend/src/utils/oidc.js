import { authRequest } from './api.js';

const RETURN_PATH = 'caddy_ui_oidc_return';

// Sends the browser to the identity provider, remembering the page it was asked to sign in for.
export async function signInWithOidc() {
    const { url } = await authRequest('/oidc/authorize', { method: 'POST' });
    sessionStorage.setItem(RETURN_PATH, window.location.pathname + window.location.search);
    window.location.assign(url);
}

export function oidcReturnPath() {
    return sessionStorage.getItem(RETURN_PATH) || '/dashboard';
}
