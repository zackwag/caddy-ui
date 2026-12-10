import { UtilityIcon } from "./Icons.jsx";
import { localizeError } from "../utils/errorMessages.js";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { REFRESH_INTERVAL_MS, usePoll } from "../hooks/usePoll.js";
import ErrorNote from "./ErrorNote.jsx";
import Modal from "./Modal.jsx";
import { apiFetch } from "../utils/api.js";
import { formatDuration, formatNumber, formatRecentTs } from "../utils/format.js";

export default function Dashboard({ status, toast }) {
    const { t } = useTranslation();
    const [names, setNames] = useState({});
    const [editingServer, setEditingServer] = useState(null);
    const [editName, setEditName] = useState("");
    const [process, setProcess] = useState(null);
    const [processError, setProcessError] = useState(null);

    const navigate = useNavigate();

    const loadProcess = useCallback(() => {
        apiFetch("/status/process").then(setProcess).catch(setProcessError);
    }, []);

    useEffect(() => {
        apiFetch("/server-names").then(setNames).catch(() => { });
    }, []);

    usePoll(loadProcess, REFRESH_INTERVAL_MS);

    const openEdit = (server) => { setEditingServer(server); setEditName(names[server.name] || ""); };

    const saveName = async () => {
        try {
            if (editName.trim()) {
                await apiFetch(`/server-names/${encodeURIComponent(editingServer.name)}`, { method: "PUT", json: { name: editName } });
                setNames(n => ({ ...n, [editingServer.name]: editName.trim() }));
                toast.success(t("dashboard.labelSaved"));
            } else {
                await apiFetch(`/server-names/${encodeURIComponent(editingServer.name)}`, { method: "DELETE" });
                setNames(n => { const x = { ...n }; delete x[editingServer.name]; return x; });
                toast.success(t("dashboard.labelRemoved"));
            }
            setEditingServer(null);
        } catch (e) { toast.error(e); }
    };

    const upstreamsKnown = status?.upstreamsTotal != null;
    const upstreamsOffline = upstreamsKnown ? status.upstreamsTotal - status.upstreamsOnline : 0;

    if (!status) {
        return <div className="loading">{t("common.loading")}</div>;
    }

    const instanceLabel = status.instance && (
        <span className="mono inline-muted" title={status.instance.id}>
            <UtilityIcon name="dot" size={6} />{" "}{status.instance.name || status.instance.id}
        </span>
    );

    return (
        <>
            <div className="gap-16">
                <div className="grid-4">
                    <div className="card">
                        <div className="card-title">{t("dashboard.status")}</div>
                        <div className="stat-val" style={{ color: status.online ? "var(--accent)" : "var(--danger)" }}>{status.online ? t("dashboard.online") : t("dashboard.offline")}</div>
                        <div className="stat-label">{t("dashboard.caddyServer")}</div>
                    </div>
                    <div className="card card-clickable" onClick={() => navigate("/caddyfile")}>
                        <div className="card-title">{t("dashboard.servers")}</div>
                        <div className="stat-val">{status.online ? status.serverCount : "—"}</div>
                        <div className="stat-label">{t("dashboard.activeHttpServers")}</div>
                    </div>
                    <div className="card card-clickable" onClick={() => navigate("/tls")}>
                        <div className="card-title">{t("dashboard.tls")}</div>
                        <div className="stat-val" style={{ fontSize: 20, paddingTop: 6 }}>
                            {status.online ? <span className="badge badge-green">{t("dashboard.enabled")}</span> : "—"}
                        </div>
                        <div className="stat-label">{t("dashboard.certificateManagement")}</div>
                    </div>
                    <div className="card card-clickable" title={t("dashboard.upstreamDetailsHint")} onClick={() => navigate("/routes")}>
                        <div className="card-title">{t("dashboard.upstreams")}</div>
                        <div className="stat-val" style={{ color: !upstreamsKnown ? "var(--text)" : upstreamsOffline > 0 ? "var(--danger)" : "var(--accent)" }}>
                            {upstreamsKnown ? `${status.upstreamsOnline}/${status.upstreamsTotal}` : "—"}
                        </div>
                        <div className="stat-label">{!upstreamsKnown ? "—" : upstreamsOffline > 0 ? t("dashboard.offlineCount", { count: upstreamsOffline }) : t("dashboard.allOnline")}</div>
                    </div>
                </div>

                <div className="card">
                    <div className="card-title">{t("dashboard.process")}</div>
                    {!process ? (
                        processError ? <ErrorNote error={processError} /> : <div className="loading">{t("common.loading")}</div>
                    ) : !process.ok ? (
                        <div className="flex-between">
                            <span className="loading">{t("dashboard.metricsNotEnabled")}</span>
                            <button className="btn btn-ghost btn--sm" onClick={() => navigate("/metrics")}>{t("dashboard.enableInMetrics")} <UtilityIcon name="arrowRight" /></button>
                        </div>
                    ) : (
                        <div className="process-grid">
                            {process.version && process.version !== 'unknown' && (
                                <div>
                                    <span className="field-label">{t("dashboard.version")}</span>
                                    <div className="data-val">{process.version}</div>
                                </div>
                            )}
                            <div>
                                <span className="field-label">{t("dashboard.uptime")}</span>
                                <div className="data-val data-val--accent">{process.uptimeSeconds !== null ? formatDuration(process.uptimeSeconds * 1000) : "—"}</div>
                            </div>
                            <div>
                                <span className="field-label">{t("dashboard.heap")}</span>
                                <div className="data-val">
                                    {process.memAlloc !== null ? `${formatNumber(process.memAlloc)} MB` : "—"}
                                    {process.memSys !== null && <span className="inline-muted">/ {t("dashboard.systemMemory", { value: formatNumber(process.memSys) })}</span>}
                                </div>
                            </div>
                            <div>
                                <span className="field-label">{t("dashboard.lastReload")}</span>
                                <div className="data-val" style={{ color: process.lastReloadSuccess ? "var(--text)" : "var(--danger)" }}>
                                    {process.lastReload ? formatRecentTs(process.lastReload) : "—"}
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {status.online && status.servers?.length > 0 && (
                    <div className="card">
                        <div className="card-title">{t("dashboard.httpServers")}</div>
                        <div className="table-wrap">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>{t("dashboard.label")}</th>
                                        <th title={t("dashboard.serverIdHint")}>{t("dashboard.serverId")} <span className="th-hint"><UtilityIcon name="info" /></span></th>
                                        <th>{t("dashboard.listensOn")}</th>
                                        <th>{t("dashboard.routes")}</th>
                                        <th>{t("dashboard.status")}</th>
                                        <th />
                                    </tr>
                                </thead>
                                <tbody>
                                    {status.servers.map(s => (
                                        <tr key={s.name} className="row-clickable" onClick={() => navigate(`/routes?filter=${s.name}`)} title={t("dashboard.showRoutesOn", { server: s.name })}>
                                            <td>{names[s.name] || <span className="cell-muted">—</span>}</td>
                                            <td>
                                                <span className="mono">{s.name}</span>
                                                {instanceLabel}
                                            </td>
                                            <td className="mono cell-muted">{s.listen?.join(", ") || t("dashboard.noListeners")}</td>
                                            <td><span className="badge badge-blue">{s.routeCount}</span></td>
                                            <td><span className="badge badge-green">{t("dashboard.active")}</span></td>
                                            <td className="cell-actions">
                                                <span
                                                    className="server-edit-icon"
                                                    title={t("dashboard.editLabel")}
                                                    onClick={e => { e.stopPropagation(); openEdit(s); }}
                                                ><UtilityIcon name="pencil" /></span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {!status.online && (
                    <div className="card card-danger">
                        <div className="card-title">{t("dashboard.connectionError")}</div>
                        <div className="loading">{localizeError(status, t)}</div>
                    </div>
                )}
            </div>

            {editingServer && (
                <Modal title={t("dashboard.editLabel")} onClose={() => setEditingServer(null)} dirty={editName !== (names[editingServer.name] || "")}>
                    <div className="server-facts">
                        <div>
                            <span className="field-label">{t("dashboard.serverId")}</span>
                            <div className="data-val">
                                <span className="mono">{editingServer.name}</span>
                                {instanceLabel}
                            </div>
                        </div>
                        <div>
                            <span className="field-label">{t("dashboard.listensOn")}</span>
                            <div className="data-val mono">{editingServer.listen?.join(", ") || t("dashboard.noListeners")}</div>
                        </div>
                        <div>
                            <span className="field-label">{t("dashboard.routes")}</span>
                            <div className="data-val mono">{editingServer.routeCount}</div>
                        </div>
                    </div>
                    <div className="field">
                        <label>{t("dashboard.label")}</label>
                        <input value={editName} onChange={e => setEditName(e.target.value)} placeholder={t("dashboard.labelPlaceholder")} autoFocus onKeyDown={e => e.key === 'Enter' && saveName()} />
                    </div>
                    <div className="modal-hint">
                        <Trans i18nKey="dashboard.labelHint" components={{ code: <code /> }} />
                    </div>
                    <div className="btn-row flex-end">
                        <button className="btn btn-ghost" onClick={() => setEditingServer(null)}>{t("common.cancel")}</button>
                        <button className="btn btn-primary" onClick={saveName}>{t("common.save")}</button>
                    </div>
                </Modal>
            )}
        </>
    );
}
