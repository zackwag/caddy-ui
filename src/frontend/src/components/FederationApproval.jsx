import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useFetch } from "../hooks/useFetch.js";
import { apiFetch } from "../utils/api.js";
import ErrorNote from "./ErrorNote.jsx";
import LoginCard, { LoginLogo } from "./LoginCard.jsx";

// Where a central caddy/ui sends the administrator to approve its access to one
// instance here. Sign-in comes first, on this page, so passkeys and TOTP work.
export default function FederationApproval() {
    const { t } = useTranslation();
    const [params] = useSearchParams();
    const client = params.get("client") || "";
    const instance = params.get("instance") || "";
    const { data, error } = useFetch(`/federation/request?${new URLSearchParams({ client, instance })}`);
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState(null);

    // Only to a central this backend trusts, at its fixed callback; the central
    // checks that `state` belongs to the sign-in it started.
    const returnToCentral = query => {
        const search = new URLSearchParams({ ...query, state: params.get("state") || "" });
        window.location.assign(`${data.client}/federation/callback?${search}`);
    };

    const approve = async () => {
        setBusy(true);
        setFailure(null);
        try {
            const { code } = await apiFetch("/federation/codes", { method: "POST", json: { client, instance, challenge: params.get("challenge") } });
            returnToCentral({ code });
        } catch (err) {
            setFailure(err);
            setBusy(false);
        }
    };

    return <LoginCard>
        <LoginLogo />
        <ErrorNote error={error || failure} />
        {data && <>
            <p className="auth-request">{t("federation.request", { client: data.client, instance: data.instance.name, hours: data.hours })}</p>
            <p className="auth-help">{t("federation.scope")}</p>
            <button className="btn btn-primary btn--full" disabled={busy} onClick={approve}>{t("federation.allow")}</button>
            <button className="btn btn-ghost btn--full" disabled={busy} onClick={() => returnToCentral({ error: "access_denied" })}>{t("federation.deny")}</button>
        </>}
    </LoginCard>;
}
