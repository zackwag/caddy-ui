import { useState } from "react";
import { useTranslation } from "react-i18next";
import { authRequest } from "../utils/api.js";
import LoginCard, { LoginLogo } from './LoginCard.jsx';
import TotpLogin from './TotpLogin.jsx';
import AuthSetup from './AuthSetup.jsx';
import AuthRecovery from './AuthRecovery.jsx';
import { localizeError } from '../utils/errorMessages.js';
import { signInWithOidc } from '../utils/oidc.js';
import { passkeyProblem, signInWithPasskey } from '../utils/passkeys.js';

export default function Login({ authState, onLogin, sessionExpired }) {
    const { t } = useTranslation();
    const [totpPending, setTotpPending] = useState(!!authState?.totpPending);
    const [recovering, setRecovering] = useState(false);
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState(sessionExpired ? t("login.sessionExpired") : "");
    const [loading, setLoading] = useState(false);
    const problem = passkeyProblem({ origin: authState?.passkeyOrigin });

    async function passkeyLogin() {
        setLoading(true);
        setError('');
        try {
            await signInWithPasskey();
            setPassword('');
            await onLogin();
        } catch (error) { setError(localizeError(error, t)); }
        finally { setLoading(false); }
    }

    async function oidcLogin() {
        setLoading(true);
        setError('');
        try {
            await signInWithOidc();
        } catch (error) {
            setError(localizeError(error, t));
            setLoading(false);
        }
    }

    const login = async event => {
        event.preventDefault();
        if (!username || !password) {
            return;
        }
        setLoading(true);
        setError("");
        try {
            const result = await authRequest('/sessions', {
                method: "POST",
                json: { username, password },
            });
            setPassword('');
            if (result.totpRequired) {
                setTotpPending(true);
            } else {
                await onLogin();
            }
        } catch (error) {
            setError(error.code === 'UNAUTHORIZED' ? t('login.failed') : localizeError(error, t));
        } finally {
            setLoading(false);
        }
    };

    if (totpPending) {
        return <TotpLogin onLogin={onLogin} onCancel={() => setTotpPending(false)} />;
    }
    if (recovering) {
        return <AuthRecovery onCancel={() => setRecovering(false)} onComplete={async () => { setRecovering(false); await onLogin(); }} />;
    }
    if (authState?.setupRequired && (!authState.enrollmentRequired || authState.enrollmentAuthenticated)) {
        return <AuthSetup enrollment={authState.enrollmentRequired} onComplete={onLogin} />;
    }

    return (
        <LoginCard onSubmit={login}>
            <LoginLogo />
            <div className="login-sub">{t("login.serverManager")}</div>
            {authState?.enrollmentRequired && <p className="auth-help">{t('login.legacyHint')}</p>}
            {error && <div className="login-error" role="alert">{error}</div>}
            <div className="field">
                <label htmlFor="login-username">{t("login.username")}</label>
                <input id="login-username" autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} autoFocus />
            </div>
            <div className="field">
                <label htmlFor="login-password">{t("login.password")}</label>
                <input id="login-password" autoComplete="current-password" type="password" value={password} onChange={e => setPassword(e.target.value)} />
            </div>
            <button className="btn btn-primary btn--full" type="submit" disabled={loading || !username || !password}>
                {loading ? t("login.signingIn") : t("login.signIn")}
            </button>
            {authState?.passkeyUnavailableReason === 'ip-address' && <p className="auth-help">{t('errors.passkeyIpUnavailable')}</p>}
            {authState?.passkeyLoginAvailable && <>
                <button type="button" className="btn btn--full" disabled={loading || !!problem} onClick={passkeyLogin}>{t('passkeys.signIn')}</button>
                {problem && <p className="auth-help">{t(problem.key, problem.values)}</p>}
            </>}
            {authState?.oidcEnabled && <button type="button" className="btn btn--full" disabled={loading} onClick={oidcLogin}>{t('login.oidcSignIn')}</button>}
            {!authState?.setupRequired && <button type="button" className="btn btn--full" disabled={loading} onClick={() => setRecovering(true)}>{t('login.forgotPassword')}</button>}
        </LoginCard>
    );
}
