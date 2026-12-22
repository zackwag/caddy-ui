import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetch } from "../hooks/useFetch.js";
import { NOTIFICATION_PROVIDERS } from "../notificationProviders.js";
import { apiFetch } from "../utils/api.js";
import ErrorNote from "./ErrorNote.jsx";
import NotificationMessages from "./NotificationMessages.jsx";
import Select from "./Select.jsx";

// eslint-disable-next-line i18next/no-literal-string -- Example webhook payload, intentionally literal
const CUSTOM_SCHEMA = `{
  "title": "Upstream offline",
  "message": "example.com (10.0.0.5:8080) is unreachable",
  "priority": "high" | "default" | "low",
  "timestamp": "2026-08-18T12:00:00.000Z"
}`;

// The chosen provider's settings.
function ProviderFields({ provider, settings, onChange }) {
    const { t } = useTranslation();
    const { fields, hintKey } = NOTIFICATION_PROVIDERS[provider];
    return (
        <div className="config-grid">
            {fields.map(({ key, labelKey, type, placeholder, placeholderKey, options }) => (
                <div key={key} className={options ? undefined : "config-grid-full"}>
                    <label className="field-label">{t(labelKey)}</label>
                    {options ? (
                        <Select value={settings[key]} onChange={e => onChange({ [key]: e.target.value })}>
                            {options.map(option => <option key={option} value={option}>{option}</option>)}
                        </Select>
                    ) : (
                        <input
                            className="config-input"
                            type={type}
                            placeholder={placeholderKey ? t(placeholderKey) : placeholder}
                            value={settings[key]}
                            onChange={e => onChange({ [key]: e.target.value })}
                        />
                    )}
                </div>
            ))}
            {hintKey && <div className="hint config-grid-full" style={{ marginBottom: 0 }}>{t(hintKey)}</div>}
        </div>
    );
}

export default function Notifications({ toast }) {
    const { t } = useTranslation();
    const { data: config, error, setData: setConfig } = useFetch('/notifications/config');
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);

    if (!config) {
        return error ? <ErrorNote error={error} /> : <div className="loading">{t("common.loading")}</div>;
    }

    const update = (patch) => setConfig(c => ({ ...c, ...patch }));
    const updateSection = (section, patch) => setConfig(c => ({ ...c, [section]: { ...c[section], ...patch } }));

    const save = async () => {
        setSaving(true);
        try {
            const saved = await apiFetch('/notifications/config', { method: 'PUT', json: config });
            setConfig(() => saved);
            toast.success(t("notifications.saved"));
        } catch (err) {
            toast.error(err);
        } finally {
            setSaving(false);
        }
    };

    const test = async () => {
        setTesting(true);
        try {
            await apiFetch('/notifications/test', { method: 'POST' });
            toast.success(t("notifications.testSent"));
        } catch (err) {
            toast.error(err);
        } finally {
            setTesting(false);
        }
    };

    return (
        <div className="gap-16">
            <div className="card">
                <div className="card-title">{t("notifications.title")}</div>

                <div className="field">
                    <button
                        type="button"
                        className={`btn notifications-enabled-btn ${config.enabled ? "btn-danger" : "btn-primary"}`}
                        onClick={() => update({ enabled: !config.enabled })}
                    >
                        {config.enabled ? t("notifications.disable") : t("notifications.enable")}
                    </button>
                </div>

                <div className="config-section-divider" />

                <div className="config-grid">
                    <div>
                        <label className="field-label">{t("notifications.provider")}</label>
                        <Select value={config.provider} onChange={e => update({ provider: e.target.value })}>
                            {Object.entries(NOTIFICATION_PROVIDERS).map(([provider, { name, nameKey }]) => (
                                <option key={provider} value={provider}>{name ?? t(nameKey)}</option>
                            ))}
                        </Select>
                    </div>
                </div>

                <ProviderFields provider={config.provider} settings={config[config.provider]} onChange={patch => updateSection(config.provider, patch)} />

                {config.provider === 'custom' && (
                    <div style={{ marginTop: '12px' }}>
                        <label className="field-label">{t("notifications.jsonSchema")}</label>
                        <pre className="history-preview" style={{ marginTop: '6px', whiteSpace: 'pre' }}>{CUSTOM_SCHEMA}</pre>
                        <div className="hint" style={{ marginTop: '6px', marginBottom: 0 }}>
                            {t("notifications.jsonSchemaHint")}
                        </div>
                    </div>
                )}
            </div>

            <div className="card">
                <div className="card-title">{t("notifications.triggers")}</div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {Object.entries(config.triggers).map(([trigger, enabled]) => (
                        <label key={trigger} className="config-checkbox-label">
                            <input
                                type="checkbox"
                                className="config-checkbox"
                                checked={enabled}
                                onChange={e => updateSection('triggers', { [trigger]: e.target.checked })}
                            />
                            {t(`notifications.${trigger}`)}
                        </label>
                    ))}
                </div>
                <div className="hint" style={{ marginTop: 12, marginBottom: 0 }}>
                    {t("notifications.routeAlertHint")}
                </div>
                <div className="hint" style={{ marginTop: 12, marginBottom: 0 }}>
                    {t("notifications.authenticationHint")}
                </div>
                <div className="hint" style={{ marginTop: 12, marginBottom: 0 }}>
                    {t("notifications.configurationChangeHint")}
                </div>
            </div>

            <NotificationMessages overrides={config.overrides} onChange={overrides => update({ overrides })} />

            <div className="card">
                <div className="card-title">{t("notifications.debounce")}</div>
                <div className="config-grid">
                    <div>
                        <label className="field-label">{t("notifications.cooldownMinutes")}</label>
                        <input
                            className="config-input"
                            type="number"
                            min="1"
                            max="1440"
                            value={config.debounceMinutes}
                            onChange={e => update({ debounceMinutes: parseInt(e.target.value) || 30 })}
                        />
                    </div>
                </div>
                <div className="hint">
                    {t("notifications.cooldownHint")}
                </div>
            </div>

            <div className="btn-row notif-footer-actions">
                <button className="btn btn-primary notif-save-btn" onClick={save} disabled={saving}>
                    {saving ? t("common.saving") : t("common.save")}
                </button>
                <button className="btn btn-ghost notif-test-btn" onClick={test} disabled={testing || !config.enabled}>
                    {testing ? t("notifications.sending") : t("notifications.testNotification")}
                </button>
            </div>
        </div>
    );
}
