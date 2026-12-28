import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { authRequest } from "../utils/api.js";
import { oidcReturnPath } from "../utils/oidc.js";
import ErrorNote from "./ErrorNote.jsx";
import LoginCard, { LoginLogo } from "./LoginCard.jsx";

// Where the identity provider sends the browser back. The page posts what it
// got: the session cookie is SameSite=Strict, so the redirect itself lacks it.
export default function OidcCallback({ onLogin }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [error, setError] = useState(null);
    const started = useRef(false);

    useEffect(() => {
        // A code can be redeemed once: StrictMode's second effect must not try again.
        if (started.current) {
            return;
        }
        started.current = true;
        authRequest("/oidc/callback", { method: "POST", json: { query: window.location.search } })
            .then(onLogin)
            .then(() => navigate(oidcReturnPath(), { replace: true }))
            .catch(setError);
    }, [navigate, onLogin]);

    return <LoginCard>
        <LoginLogo />
        {!error && <p className="auth-help">{t("login.signingIn")}</p>}
        <ErrorNote error={error} />
        {error && <button className="btn btn-primary btn--full" onClick={() => navigate(oidcReturnPath(), { replace: true })}>{t("login.backToLogin")}</button>}
    </LoginCard>;
}
