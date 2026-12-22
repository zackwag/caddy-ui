import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiFetch } from "../utils/api.js";
import { signInToRemote } from "../utils/remoteSignIn.js";
import ErrorNote from "./ErrorNote.jsx";
import LoginCard, { LoginLogo } from "./LoginCard.jsx";

// In place of a remote instance's views until this browser session signs in to it.
export default function RemoteSignIn({ instance, toast }) {
    const { t } = useTranslation();
    const [busy, setBusy] = useState(false);
    const signIn = () => {
        setBusy(true);
        signInToRemote(instance.id).catch(error => {
            toast.error(error);
            setBusy(false);
        });
    };
    return <div className="card">
        <p className="auth-request">{t("federation.signInPrompt", { name: instance.name, url: instance.backendUrl })}</p>
        <button className="btn btn-primary" disabled={busy} onClick={signIn}>{t("federation.signIn")}</button>
    </div>;
}

// Where the remote sends the browser back, with a code to redeem or the administrator's refusal.
export function FederationCallback({ onSignedIn }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const [error, setError] = useState(null);
    const started = useRef(false);

    useEffect(() => {
        // A code can be redeemed once: StrictMode's second effect must not try again.
        if (started.current) {
            return;
        }
        started.current = true;
        if (params.get("error")) {
            setError({ denied: true });
            return;
        }
        apiFetch("/federation/callback", { method: "POST", json: { state: params.get("state"), code: params.get("code") } })
            .then(({ instanceId }) => onSignedIn(instanceId))
            .catch(setError);
    }, [params, onSignedIn]);

    return <LoginCard>
        <LoginLogo />
        {!error && <p className="auth-help">{t("federation.signingIn")}</p>}
        {error?.denied ? <p className="login-error" role="alert">{t("federation.denied")}</p> : <ErrorNote error={error} />}
        {error && <button className="btn btn-primary btn--full" onClick={() => navigate("/instances", { replace: true })}>{t("federation.backToInstances")}</button>}
    </LoginCard>;
}
