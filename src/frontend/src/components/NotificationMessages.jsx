import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetch } from "../hooks/useFetch.js";
import { apiFetch } from "../utils/api.js";
import ErrorNote from "./ErrorNote.jsx";
import Modal from "./Modal.jsx";
import Select from "./Select.jsx";

const FIELDS = ["title", "message", "priority"];
const [TITLE, MESSAGE, PRIORITY] = FIELDS;
// Waits for a pause in typing before asking the backend for a preview
const PREVIEW_DELAY_MS = 400;

// The fields of `draft` that differ from the event's defaults: what an override
// stores, so a reset or an unchanged default saves nothing.
function changedFields(definition, draft) {
    return Object.fromEntries(FIELDS.filter(field => draft[field] !== definition[field]).map(field => [field, draft[field]]));
}

// The title, message and priority of each notification event, edited in the
// page's draft: `overrides` as stored in the notification configuration.
export default function NotificationMessages({ overrides, onChange }) {
    const { t } = useTranslation();
    const { data, error } = useFetch("/notifications/events");
    const [editing, setEditing] = useState(null);

    const apply = (id, override) => {
        const others = Object.fromEntries(Object.entries(overrides).filter(([event]) => event !== id));
        onChange(Object.keys(override).length ? { ...others, [id]: override } : others);
        setEditing(null);
    };

    return (
        <div className="card">
            <div className="card-title">{t("notifications.messages")}</div>
            <div className="hint" style={{ marginTop: 0 }}>{t("notifications.messagesHint")}</div>
            {!data ? (error ? <ErrorNote error={error} /> : <div className="loading">{t("common.loading")}</div>) : (
                <div className="table-wrap">
                    <table className="table">
                        <thead>
                            <tr>
                                <th>{t("notifications.event")}</th>
                                <th>{t("notifications.trigger")}</th>
                                <th>{t("notifications.priority")}</th>
                                <th>{t("notifications.status")}</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody>
                            {Object.entries(data.events).map(([id, definition]) => {
                                const override = overrides[id];
                                return (
                                    // The whole row opens the editor, so it's reachable while a narrow screen scrolls the table
                                    <tr key={id} className="row-clickable" onClick={() => setEditing(id)}>
                                        <td>{t(`notifications.events.${id}`)}</td>
                                        <td className="cell-muted">{definition.trigger ? t(`notifications.${definition.trigger}`) : t("notifications.testNotification")}</td>
                                        <td>{t(`notifications.priorities.${override?.priority ?? definition.priority}`)}</td>
                                        <td>
                                            <span className={`badge ${override ? "badge-blue" : "badge-muted"}`}>
                                                {override ? t("notifications.customized") : t("notifications.defaultWording")}
                                            </span>
                                        </td>
                                        <td style={{ textAlign: "end" }}>
                                            <button type="button" className="btn btn-ghost" onClick={() => setEditing(id)}>{t("notifications.editMessage")}</button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
            {editing && data && (
                <MessageEditor
                    id={editing}
                    definition={data.events[editing]}
                    override={overrides[editing]}
                    priorities={data.priorities}
                    limits={data.limits}
                    onApply={override => apply(editing, override)}
                    onClose={() => setEditing(null)}
                />
            )}
        </div>
    );
}

function MessageEditor({ id, definition, override, priorities, limits, onApply, onClose }) {
    const { t } = useTranslation();
    const initial = Object.fromEntries(FIELDS.map(field => [field, override?.[field] ?? definition[field]]));
    const [draft, setDraft] = useState(initial);
    const [preview, setPreview] = useState(null);
    const [previewError, setPreviewError] = useState(null);
    const changed = changedFields(definition, draft);
    const changedKey = JSON.stringify(changed);

    // The backend renders and validates exactly as delivery would.
    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const result = await apiFetch("/notifications/preview", { method: "POST", json: { event: id, override: JSON.parse(changedKey) }, signal: controller.signal });
                setPreview({ ...result, key: changedKey });
                setPreviewError(null);
            } catch (err) {
                if (!controller.signal.aborted) {
                    setPreviewError(err);
                }
            }
        }, PREVIEW_DELAY_MS);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [id, changedKey]);

    const current = preview?.key === changedKey ? preview : null;
    const problems = field => (current?.errors ?? []).filter(problem => problem.field === field)
        .map(problem => t(`notifications.problems.${problem.reason}`, { limit: problem.limit, variables: problem.variables?.join(", ") }));
    const update = field => e => setDraft(previous => ({ ...previous, [field]: e.target.value }));
    const fieldNote = field => (
        <>
            {problems(field).map(problem => <div key={problem} className="hint" style={{ color: "var(--danger)", marginTop: 4, marginBottom: 0 }}>{problem}</div>)}
            {draft[field] !== definition[field] && (
                <div className="hint" style={{ marginTop: 4, marginBottom: 0, whiteSpace: "pre-wrap" }}>
                    {t("notifications.defaultValue", { value: field === PRIORITY ? t(`notifications.priorities.${definition.priority}`) : definition[field] })}
                </div>
            )}
        </>
    );

    return (
        <Modal
            title={t("notifications.editMessageTitle", { event: t(`notifications.events.${id}`) })}
            onClose={onClose}
            dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
            style={{ width: 680 }}
        >
            <div className="field">
                <label htmlFor="notification-title">{t("notifications.messageTitle")}</label>
                <input id="notification-title" className="config-input" value={draft.title} maxLength={limits.title} onChange={update(TITLE)} spellCheck={false} />
                {fieldNote(TITLE)}
            </div>
            <div className="field">
                <label htmlFor="notification-message">{t("notifications.messageBody")}</label>
                <textarea id="notification-message" className="config-input" rows={5} value={draft.message} maxLength={limits.message} onChange={update(MESSAGE)} spellCheck={false} style={{ resize: "vertical" }} />
                {fieldNote(MESSAGE)}
            </div>
            <div className="field">
                <label htmlFor="notification-priority">{t("notifications.priority")}</label>
                <Select id="notification-priority" value={draft.priority} onChange={update(PRIORITY)}>
                    {priorities.map(priority => <option key={priority} value={priority}>{t(`notifications.priorities.${priority}`)}</option>)}
                </Select>
                {fieldNote(PRIORITY)}
            </div>

            <div className="field">
                <span className="field-label">{t("notifications.variables")}</span>
                <div className="hint" style={{ marginTop: 4 }}>{t("notifications.variablesHint")}</div>
                <ul style={{ margin: "6px 0 0", paddingInlineStart: 18 }}>
                    {definition.variables.map(name => (
                        <li key={name} className="hint" style={{ margin: 0 }}>
                            <code dir="ltr">{`{${name}}`}</code> {t(`notifications.variableDescriptions.${name}`)}
                        </li>
                    ))}
                </ul>
            </div>

            <div className="field">
                <span className="field-label">{t("notifications.preview")}</span>
                {previewError ? <ErrorNote error={previewError} /> : (
                    <div className="history-preview" style={{ marginTop: 6, whiteSpace: "pre-wrap", opacity: current ? 1 : 0.5 }} aria-busy={!current}>
                        {preview && (
                            <>
                                <div><strong>{preview.alert.title}</strong></div>
                                <div>{preview.alert.message}</div>
                                <div className="cell-muted" style={{ marginTop: 8 }}>
                                    {t("notifications.previewPriority", { priority: t(`notifications.priorities.${preview.alert.priority}`) })}
                                </div>
                            </>
                        )}
                    </div>
                )}
            </div>

            {problems(undefined).map(problem => <div key={problem} className="hint" style={{ color: "var(--danger)" }}>{problem}</div>)}

            <div className="btn-row flex-end">
                <button type="button" className="btn btn-ghost" onClick={() => setDraft({ title: definition.title, message: definition.message, priority: definition.priority })}
                    disabled={!Object.keys(changed).length}>
                    {t("notifications.resetToDefault")}
                </button>
                <button type="button" className="btn btn-ghost" onClick={onClose}>{t("common.cancel")}</button>
                <button type="button" className="btn btn-primary" onClick={() => onApply(changed)} disabled={!current || current.errors.length > 0}>
                    {t("notifications.applyMessage")}
                </button>
            </div>
        </Modal>
    );
}
