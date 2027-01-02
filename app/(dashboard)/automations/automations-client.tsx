"use client";

import { useState, useTransition } from "react";
import {
  setAutomationEnabled,
  saveAutomationConfig,
  listAutomationCards,
  listUrgentAlerts,
  resolveUrgentAlert,
  type AutomationCardData,
  type UrgentAlertRow,
} from "@/lib/actions/automations";
import {
  createKnowledgeEntry,
  updateKnowledgeEntry,
  deleteKnowledgeEntry,
  uploadKnowledgeFile,
  listKnowledgeEntries,
  type KnowledgeEntryRow,
} from "@/lib/actions/knowledge-entries";
import { listQuotes, setQuotePrice, sendQuote, setQuoteResponse, type QuoteRow } from "@/lib/actions/quotes";
import type {
  AutomationType,
  SmsFollowUpConfig,
  JobReminderConfig,
  PostServiceFollowUpConfig,
  UrgentEscalationConfig,
  CustomerValueConfig,
} from "@/lib/automations";
import { UpgradePopup } from "@/components/upgrade-popup";

const OUTCOME_LABELS: Record<string, string> = {
  no_action: "No action taken",
  message_taken: "Message taken",
  unknown: "Unknown / unclear",
  booked: "Appointment booked",
  transferred: "Transferred",
  emergency: "Emergency",
  spam: "Spam",
};

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-AU", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const STATUS_CHIP_CLASS: Record<string, string> = {
  sent: "chip ok",
  resolved: "chip ok",
  delivered: "chip ok",
  failed: "chip bad",
  skipped: "chip off",
  scheduled: "chip",
  awaiting_reply: "chip",
};

function RunHistory({ runs }: { runs: AutomationCardData["recentRuns"] }) {
  if (runs.length === 0) return <p className="empty">No activity yet.</p>;
  return (
    <ul className="activity-list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {runs.map((r) => (
        <li
          key={r.id}
          style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--line, #eee)" }}
        >
          <span className="sub" style={{ margin: 0 }}>
            {formatDateTime(r.executedAt ?? r.createdAt)}
            {r.outcome ? ` · ${r.outcome}` : ""}
            {r.error ? ` · ${r.error}` : ""}
          </span>
          <span className={STATUS_CHIP_CLASS[r.status] ?? "chip"}>{r.status.replace(/_/g, " ")}</span>
        </li>
      ))}
    </ul>
  );
}

function AutomationToggle({
  card,
  canManage,
  onToggle,
  onLockedClick,
  toggling,
}: {
  card: AutomationCardData;
  canManage: boolean;
  onToggle: (enabled: boolean) => void;
  onLockedClick: () => void;
  toggling: boolean;
}) {
  return (
    <input
      type="checkbox"
      className="sw"
      role="switch"
      aria-label={`Turn ${card.label} on or off`}
      checked={card.enabled}
      disabled={!canManage || toggling}
      onClick={(e) => {
        if (!card.allowed) {
          e.preventDefault();
          onLockedClick();
        }
      }}
      onChange={(e) => {
        if (!card.allowed) return;
        onToggle(e.target.checked);
      }}
    />
  );
}

// One row per automation inside a section's shared card container — title
// and description on the left, plan status / toggle / settings on the
// right, matching the redesigned Automations page's "During the call" /
// "After the call" grouped list layout.
function AutomationRow({
  card,
  canManage,
  onToggle,
  onLockedClick,
  toggling,
  isLast,
  children,
}: {
  card: AutomationCardData;
  canManage: boolean;
  onToggle: (enabled: boolean) => void;
  onLockedClick: () => void;
  toggling: boolean;
  isLast: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div style={{ padding: "18px 24px", borderBottom: isLast ? "none" : "1px solid var(--line)" }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 14 }}>
        <div style={{ minWidth: 220, flex: 1 }}>
          <b>{card.label}</b>
          <p className="sub" style={{ margin: "4px 0 0" }}>
            {card.description}
          </p>
        </div>
        <div className="row" style={{ gap: 14, flexShrink: 0 }}>
          {!card.allowed && (
            <span className="sub" style={{ margin: 0, whiteSpace: "nowrap" }}>
              Not on your plan
            </span>
          )}
          <AutomationToggle card={card} canManage={canManage} onToggle={onToggle} onLockedClick={onLockedClick} toggling={toggling} />
          <button
            type="button"
            className="btn soft"
            onClick={() => (card.allowed ? setExpanded((v) => !v) : onLockedClick())}
          >
            {expanded && card.allowed ? "Hide settings" : "Settings"}
          </button>
        </div>
      </div>
      {expanded && card.allowed && (
        <div style={{ marginTop: 14 }}>
          {children}
          <h3 style={{ marginTop: 18, fontSize: 14 }}>Recent activity</h3>
          <RunHistory runs={card.recentRuns} />
        </div>
      )}
    </div>
  );
}

// The featured hero card — customer value classification is pulled out of
// the grouped lists and shown first, full-width, with the high/standard/low
// bar illustration from the redesign.
function FeaturedCard({
  card,
  canManage,
  onToggle,
  onLockedClick,
  toggling,
  children,
}: {
  card: AutomationCardData;
  canManage: boolean;
  onToggle: (enabled: boolean) => void;
  onLockedClick: () => void;
  toggling: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section
      style={{
        marginBottom: 24,
        borderRadius: 20,
        overflow: "hidden",
        background: "linear-gradient(90deg, var(--violet-dark) 0%, var(--violet) 55%, var(--bright) 100%)",
        boxShadow: "var(--shadow)",
      }}
    >
      <div
        className="row"
        style={{ alignItems: "stretch", justifyContent: "space-between", flexWrap: "wrap", gap: 0 }}
      >
        <div style={{ padding: 28, flex: "1 1 320px", minWidth: 280 }}>
          <h2 style={{ margin: 0, color: "#fff" }}>{card.label}</h2>
          <p style={{ margin: "8px 0 0", color: "rgba(255,255,255,0.82)", maxWidth: 420 }}>{card.description}</p>
          <div className="row" style={{ gap: 14, marginTop: 20 }}>
            <AutomationToggle card={card} canManage={canManage} onToggle={onToggle} onLockedClick={onLockedClick} toggling={toggling} />
            <span style={{ color: "#fff", fontWeight: 600 }}>{card.allowed ? (card.enabled ? "On" : "Off") : "Not on your plan"}</span>
            <button
              type="button"
              className="btn soft"
              onClick={() => (card.allowed ? setExpanded((v) => !v) : onLockedClick())}
            >
              {expanded && card.allowed ? "Hide settings" : "Settings"}
            </button>
          </div>
        </div>
        <div
          className="row"
          style={{ alignItems: "flex-end", justifyContent: "center", gap: 28, padding: "28px 36px", flex: "1 1 260px" }}
        >
          {[
            { label: "High value", height: 120, opacity: 1 },
            { label: "Standard", height: 88, opacity: 0.6 },
            { label: "Lower value", height: 58, opacity: 0.35 },
          ].map((bar) => (
            <div key={bar.label} style={{ display: "grid", justifyItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 34,
                  height: bar.height,
                  borderRadius: 999,
                  background: `rgba(255,255,255,${bar.opacity})`,
                }}
              />
              <span style={{ color: "#fff", fontSize: 13.5, fontWeight: 600, whiteSpace: "nowrap" }}>{bar.label}</span>
            </div>
          ))}
        </div>
      </div>
      {expanded && card.allowed && (
        <div style={{ padding: "0 28px 28px", background: "#fff" }}>
          <div style={{ paddingTop: 20 }}>
            {children}
            <h3 style={{ marginTop: 18, fontSize: 14 }}>Recent activity</h3>
            <RunHistory runs={card.recentRuns} />
          </div>
        </div>
      )}
    </section>
  );
}

function SaveBar({
  saving,
  error,
  success,
  onSave,
  disabled,
}: {
  saving: boolean;
  error: string | null;
  success: boolean;
  onSave: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="row" style={{ gap: 10, marginTop: 10, alignItems: "center" }}>
      <button type="button" className="btn" disabled={saving || disabled} onClick={onSave}>
        {saving ? "Saving…" : "Save settings"}
      </button>
      {error && (
        <p className="err" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
      {success && !error && <span className="sub" style={{ margin: 0 }}>Saved.</span>}
    </div>
  );
}

function useConfigForm<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  return { value, setValue, saving, setSaving, error, setError, success, setSuccess };
}

function SmsFollowUpFields({
  card,
  canManage,
  onSaved,
}: {
  card: AutomationCardData;
  canManage: boolean;
  onSaved: (config: SmsFollowUpConfig) => void;
}) {
  const config = card.config as SmsFollowUpConfig;
  const form = useConfigForm(config);

  function toggleOutcome(outcome: string) {
    form.setValue((v) => ({
      ...v,
      triggerOutcomes: v.triggerOutcomes.includes(outcome)
        ? v.triggerOutcomes.filter((o) => o !== outcome)
        : [...v.triggerOutcomes, outcome],
    }));
  }

  async function handleSave() {
    form.setSaving(true);
    form.setError(null);
    const result = await saveAutomationConfig("sms_follow_up", form.value);
    form.setSaving(false);
    if (result && "error" in result) {
      form.setError(result.error);
      return;
    }
    form.setSuccess(true);
    onSaved(form.value);
  }

  return (
    <div>
      <label className="field">
        <span>Send after this many minutes of no action</span>
        <input
          type="number"
          min={1}
          value={form.value.delayMinutes}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, delayMinutes: Number(e.target.value) || 0 }))}
        />
      </label>
      <fieldset style={{ border: 0, padding: 0, margin: "10px 0" }}>
        <legend className="sub" style={{ marginBottom: 6 }}>Send a follow-up for these call outcomes</legend>
        <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
          {Object.entries(OUTCOME_LABELS).map(([key, label]) => (
            <label key={key} className="row" style={{ gap: 4, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={form.value.triggerOutcomes.includes(key)}
                disabled={!canManage}
                onChange={() => toggleOutcome(key)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>Message template</span>
        <textarea
          rows={3}
          value={form.value.template}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, template: e.target.value }))}
        />
      </label>
      <p className="sub">Use {"{business_name}"} in the message — it&apos;s filled in automatically.</p>
      {canManage && <SaveBar saving={form.saving} error={form.error} success={form.success} onSave={handleSave} />}
    </div>
  );
}

function JobRemindersFields({
  card,
  canManage,
  onSaved,
}: {
  card: AutomationCardData;
  canManage: boolean;
  onSaved: (config: JobReminderConfig) => void;
}) {
  const config = card.config as JobReminderConfig;
  const [intervalsText, setIntervalsText] = useState(config.intervalsMinutes.join(", "));
  const form = useConfigForm(config);

  async function handleSave() {
    const intervalsMinutes = intervalsText
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (intervalsMinutes.length === 0) {
      form.setError("Enter at least one reminder interval, in minutes.");
      return;
    }
    const next = { ...form.value, intervalsMinutes };
    form.setSaving(true);
    form.setError(null);
    const result = await saveAutomationConfig("job_reminders", next);
    form.setSaving(false);
    if (result && "error" in result) {
      form.setError(result.error);
      return;
    }
    form.setValue(next);
    form.setSuccess(true);
    onSaved(next);
  }

  return (
    <div>
      <label className="field">
        <span>Remind this many minutes before the appointment (comma-separated for multiple)</span>
        <input
          value={intervalsText}
          placeholder="1440"
          disabled={!canManage}
          onChange={(e) => setIntervalsText(e.target.value)}
        />
      </label>
      <p className="sub">
        1440 minutes = 24 hours before — the default. Add more, comma-separated (e.g. 1440, 120 for 24 hours and 2
        hours before), if you want extra reminders too.
      </p>
      <label className="field">
        <span>Message template</span>
        <textarea
          rows={3}
          value={form.value.template}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, template: e.target.value }))}
        />
      </label>
      <p className="sub">
        Use {"{business_name}"}, {"{appointment_time}"} and {"{appointment_date}"}. Customers can reply C to cancel
        or text to reschedule.
      </p>
      {canManage && <SaveBar saving={form.saving} error={form.error} success={form.success} onSave={handleSave} />}
    </div>
  );
}

function PostServiceFields({
  card,
  canManage,
  onSaved,
}: {
  card: AutomationCardData;
  canManage: boolean;
  onSaved: (config: PostServiceFollowUpConfig) => void;
}) {
  const config = card.config as PostServiceFollowUpConfig;
  const form = useConfigForm(config);

  async function handleSave() {
    form.setSaving(true);
    form.setError(null);
    const result = await saveAutomationConfig("post_service_follow_up", form.value);
    form.setSaving(false);
    if (result && "error" in result) {
      form.setError(result.error);
      return;
    }
    form.setSuccess(true);
    onSaved(form.value);
  }

  return (
    <div>
      <label className="field">
        <span>Send this many minutes after the job is marked complete</span>
        <input
          type="number"
          min={1}
          value={form.value.delayMinutes}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, delayMinutes: Number(e.target.value) || 0 }))}
        />
      </label>
      <label className="field">
        <span>Satisfaction message</span>
        <textarea
          rows={2}
          value={form.value.satisfactionTemplate}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, satisfactionTemplate: e.target.value }))}
        />
      </label>
      <label className="field">
        <span>Review link (optional — sent only if a happy customer replies YES)</span>
        <input
          value={form.value.reviewLink}
          placeholder="https://g.page/r/your-review-link"
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, reviewLink: e.target.value }))}
        />
      </label>
      <label className="field">
        <span>Review request message</span>
        <textarea
          rows={2}
          value={form.value.reviewTemplate}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, reviewTemplate: e.target.value }))}
        />
      </label>
      <p className="sub">
        A customer who replies NO is logged as negative feedback and you&apos;re notified — no review is requested.
      </p>
      {canManage && <SaveBar saving={form.saving} error={form.error} success={form.success} onSave={handleSave} />}
    </div>
  );
}

function UrgentEscalationFields({
  card,
  canManage,
  onSaved,
}: {
  card: AutomationCardData;
  canManage: boolean;
  onSaved: (config: UrgentEscalationConfig) => void;
}) {
  const config = card.config as UrgentEscalationConfig;
  const [keywordsText, setKeywordsText] = useState(config.keywords.join(", "));
  const form = useConfigForm(config);

  async function handleSave() {
    const keywords = keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const next = { ...form.value, keywords };
    form.setSaving(true);
    form.setError(null);
    const result = await saveAutomationConfig("urgent_escalation", next);
    form.setSaving(false);
    if (result && "error" in result) {
      form.setError(result.error);
      return;
    }
    form.setValue(next);
    form.setSuccess(true);
    onSaved(next);
  }

  return (
    <div>
      <p className="sub" style={{ marginTop: 0 }}>
        Fires immediately when the receptionist judges a call an emergency, or the transcript matches one of your
        keywords. Ringly never tells a caller emergency services were contacted — always ask callers in real danger
        to contact emergency services themselves.
      </p>
      <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={form.value.smsEnabled}
            disabled={!canManage}
            onChange={(e) => form.setValue((v) => ({ ...v, smsEnabled: e.target.checked }))}
          />
          Alert by SMS
        </label>
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={form.value.emailEnabled}
            disabled={!canManage}
            onChange={(e) => form.setValue((v) => ({ ...v, emailEnabled: e.target.checked }))}
          />
          Alert by email
        </label>
      </div>
      <div className="g2">
        <label className="field">
          <span>Contact phone</span>
          <input
            type="tel"
            value={form.value.contactPhone}
            placeholder="+15551234567"
            disabled={!canManage}
            onChange={(e) => form.setValue((v) => ({ ...v, contactPhone: e.target.value }))}
          />
        </label>
        <label className="field">
          <span>Contact email</span>
          <input
            type="email"
            value={form.value.contactEmail}
            disabled={!canManage}
            onChange={(e) => form.setValue((v) => ({ ...v, contactEmail: e.target.value }))}
          />
        </label>
      </div>
      <label className="field">
        <span>Escalate to an alternative contact if unresolved after this many minutes</span>
        <input
          type="number"
          min={1}
          value={form.value.escalationMinutes}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, escalationMinutes: Number(e.target.value) || 0 }))}
        />
      </label>
      <div className="g2">
        <label className="field">
          <span>Alternative contact phone</span>
          <input
            type="tel"
            value={form.value.altContactPhone}
            disabled={!canManage}
            onChange={(e) => form.setValue((v) => ({ ...v, altContactPhone: e.target.value }))}
          />
        </label>
        <label className="field">
          <span>Alternative contact email</span>
          <input
            type="email"
            value={form.value.altContactEmail}
            disabled={!canManage}
            onChange={(e) => form.setValue((v) => ({ ...v, altContactEmail: e.target.value }))}
          />
        </label>
      </div>
      <label className="field">
        <span>Extra urgent keywords (comma-separated)</span>
        <input
          value={keywordsText}
          placeholder="gas leak, flooding, no heat"
          disabled={!canManage}
          onChange={(e) => setKeywordsText(e.target.value)}
        />
      </label>
      {canManage && <SaveBar saving={form.saving} error={form.error} success={form.success} onSave={handleSave} />}
    </div>
  );
}

function CustomerValueFields({
  card,
  canManage,
  onSaved,
}: {
  card: AutomationCardData;
  canManage: boolean;
  onSaved: (config: CustomerValueConfig) => void;
}) {
  const config = card.config as CustomerValueConfig;
  const form = useConfigForm(config);

  async function handleSave() {
    form.setSaving(true);
    form.setError(null);
    const result = await saveAutomationConfig("customer_value", form.value);
    form.setSaving(false);
    if (result && "error" in result) {
      form.setError(result.error);
      return;
    }
    form.setSuccess(true);
    onSaved(form.value);
  }

  return (
    <div>
      <p className="sub" style={{ marginTop: 0 }}>
        Based only on real activity — completed jobs, call volume and recency. No spend or invoice data is used
        because Ringly doesn&apos;t record job prices. Staff can always override a customer&apos;s classification
        on the Customer Base page.
      </p>
      <label className="field">
        <span>High value: at least this many completed jobs</span>
        <input
          type="number"
          min={1}
          value={form.value.highMinCompletedJobs}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, highMinCompletedJobs: Number(e.target.value) || 0 }))}
        />
      </label>
      <label className="field">
        <span>Lower value: at most this many calls...</span>
        <input
          type="number"
          min={0}
          value={form.value.lowMaxCalls}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, lowMaxCalls: Number(e.target.value) || 0 }))}
        />
      </label>
      <label className="field">
        <span>...and no contact within this many days</span>
        <input
          type="number"
          min={1}
          value={form.value.lowMaxAgeDays}
          disabled={!canManage}
          onChange={(e) => form.setValue((v) => ({ ...v, lowMaxAgeDays: Number(e.target.value) || 0 }))}
        />
      </label>
      {canManage && <SaveBar saving={form.saving} error={form.error} success={form.success} onSave={handleSave} />}
    </div>
  );
}

function CustomKnowledgeFields({
  entries,
  canManage,
  onChanged,
}: {
  entries: KnowledgeEntryRow[];
  canManage: boolean;
  onChanged: () => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleAddOrSave() {
    setSaving(true);
    setError(null);
    const result = editingId ? await updateKnowledgeEntry(editingId, title, body) : await createKnowledgeEntry(title, body);
    setSaving(false);
    if (result && "error" in result) {
      setError(result.error);
      return;
    }
    setTitle("");
    setBody("");
    setEditingId(null);
    onChanged();
  }

  function startEdit(entry: KnowledgeEntryRow) {
    setEditingId(entry.id);
    setTitle(entry.title);
    setBody(entry.body);
    setError(null);
  }

  async function handleDelete(id: string) {
    const result = await deleteKnowledgeEntry(id);
    if (result && "error" in result) {
      setError(result.error);
      return;
    }
    onChanged();
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    const formData = new FormData();
    formData.set("file", file);
    startTransition(async () => {
      const result = await uploadKnowledgeFile(formData);
      if (result && "error" in result) {
        setError(result.error);
        return;
      }
      onChanged();
    });
  }

  return (
    <div>
      <p className="sub" style={{ marginTop: 0 }}>
        Extra instructions, policies and FAQs the receptionist can draw on. Ringly never invents an answer it
        doesn&apos;t have — add it here instead.
      </p>
      {entries.length === 0 ? (
        <p className="empty">No custom knowledge entries yet.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 14px" }}>
          {entries.map((entry) => (
            <li key={entry.id} className="conn" style={{ marginBottom: 8 }}>
              <div>
                <b>{entry.title}</b>
                {entry.source === "upload" && <span className="chip off" style={{ marginLeft: 6 }}>Uploaded</span>}
                <p className="sub" style={{ margin: "4px 0 0" }}>
                  {entry.body.length > 160 ? `${entry.body.slice(0, 160)}…` : entry.body}
                </p>
              </div>
              {canManage && (
                <div className="row" style={{ gap: 8 }}>
                  <button type="button" className="link" onClick={() => startEdit(entry)}>
                    Edit
                  </button>
                  <button type="button" className="link" onClick={() => handleDelete(entry.id)}>
                    Remove
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <div>
          <label className="field">
            <span>Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Late cancellation policy" />
          </label>
          <label className="field">
            <span>Details</span>
            <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <div className="row" style={{ gap: 10, alignItems: "center" }}>
            <button type="button" className="btn" disabled={saving} onClick={handleAddOrSave}>
              {saving ? "Saving…" : editingId ? "Save changes" : "Add entry"}
            </button>
            {editingId && (
              <button
                type="button"
                className="btn soft"
                onClick={() => {
                  setEditingId(null);
                  setTitle("");
                  setBody("");
                }}
              >
                Cancel edit
              </button>
            )}
            <label className="btn soft" style={{ cursor: "pointer" }}>
              {isPending ? "Uploading…" : "Upload .txt / .md"}
              <input type="file" accept=".txt,.md" style={{ display: "none" }} onChange={handleUpload} disabled={isPending} />
            </label>
          </div>
          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function AlertsBanner({
  alerts,
  canResolve,
  onResolve,
}: {
  alerts: UrgentAlertRow[];
  canResolve: boolean;
  onResolve: (id: string) => void;
}) {
  const open = alerts.filter((a) => a.status !== "resolved");
  if (open.length === 0) return null;
  return (
    <section className="card" style={{ marginBottom: 18, borderColor: "var(--red, #c0392b)" }}>
      <h2 style={{ marginTop: 0 }}>Urgent job alerts</h2>
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {open.map((a) => (
          <li key={a.id} className="conn" style={{ marginBottom: 8 }}>
            <div>
              <span className={a.status === "escalated" ? "chip bad" : "chip"}>{a.status}</span>{" "}
              <b>{a.customerName || "Unknown caller"}</b> {a.customerPhone ? `· ${a.customerPhone}` : ""}
              <p className="sub" style={{ margin: "4px 0 0" }}>
                {[a.jobType, a.address, a.reason].filter(Boolean).join(" · ") || "No further details captured."}
              </p>
              <p className="sub" style={{ margin: "2px 0 0" }}>{formatDateTime(a.alertedAt)}</p>
            </div>
            {canResolve && (
              <button type="button" className="btn soft" onClick={() => onResolve(a.id)}>
                Resolve
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuotePriceForm({ quote, onSaved }: { quote: QuoteRow; onSaved: () => void }) {
  const [low, setLow] = useState("");
  const [high, setHigh] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    const lowNum = Number(low);
    const highNum = Number(high);
    startTransition(async () => {
      const result = await setQuotePrice(quote.id, lowNum, highNum);
      if (result && "error" in result) {
        setError(result.error);
        return;
      }
      onSaved();
    });
  }

  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
      <input
        type="number"
        min={0}
        placeholder="Low A$"
        value={low}
        onChange={(e) => setLow(e.target.value)}
        style={{ width: 90 }}
      />
      <span className="sub">to</span>
      <input
        type="number"
        min={0}
        placeholder="High A$"
        value={high}
        onChange={(e) => setHigh(e.target.value)}
        style={{ width: 90 }}
      />
      <button type="button" className="btn soft" disabled={pending || !low || !high} onClick={submit}>
        {pending ? "Saving…" : "Save price"}
      </button>
      {error && <span className="err">{error}</span>}
    </div>
  );
}

function QuotesPanel({ quotes, canManage, onChanged }: { quotes: QuoteRow[]; canManage: boolean; onChanged: () => void }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (quotes.length === 0) return null;

  async function handleSend(id: string) {
    setBusyId(id);
    setError(null);
    const result = await sendQuote(id);
    setBusyId(null);
    if (result && "error" in result) {
      setError(result.error);
      return;
    }
    onChanged();
  }

  async function handleResponse(id: string, accepted: boolean) {
    setBusyId(id);
    setError(null);
    const result = await setQuoteResponse(id, accepted);
    setBusyId(null);
    if (result && "error" in result) {
      setError(result.error);
      return;
    }
    onChanged();
  }

  const statusLabel: Record<QuoteRow["status"], string> = {
    needs_review: "Needs review",
    ready: "Ready to send",
    sent: "Sent",
    delivered: "Delivered",
    accepted: "Accepted",
    declined: "Declined",
  };

  return (
    <section className="card" style={{ marginBottom: 18 }}>
      <h2 style={{ marginTop: 0 }}>Quotes</h2>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {quotes.map((q) => (
          <li key={q.id} className="conn" style={{ marginBottom: 8, alignItems: "flex-start" }}>
            <div style={{ flex: 1 }}>
              <span className={q.status === "needs_review" ? "chip bad" : "chip"}>{statusLabel[q.status]}</span>{" "}
              <b>{q.customerName || "Unknown caller"}</b> {q.customerPhone ? `· ${q.customerPhone}` : ""}
              <p className="sub" style={{ margin: "4px 0 0" }}>
                {q.service}
                {q.jobDescription ? ` — ${q.jobDescription}` : ""}
                {q.location ? ` · ${q.location}` : ""}
              </p>
              {q.priceLow !== null && q.priceHigh !== null ? (
                <p className="sub" style={{ margin: "2px 0 0" }}>
                  Estimate: A${q.priceLow}
                  {q.priceHigh !== q.priceLow ? ` to A$${q.priceHigh}` : ""}
                </p>
              ) : (
                q.reviewReason && (
                  <p className="sub" style={{ margin: "2px 0 0" }}>
                    {q.reviewReason}
                  </p>
                )
              )}
              {canManage && q.status === "needs_review" && (
                <QuotePriceForm quote={q} onSaved={onChanged} />
              )}
            </div>
            {canManage && q.status === "ready" && (
              <button type="button" className="btn soft" disabled={busyId === q.id} onClick={() => handleSend(q.id)}>
                {busyId === q.id ? "Sending…" : "Send quote"}
              </button>
            )}
            {canManage && (q.status === "sent" || q.status === "delivered") && (
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="btn soft"
                  disabled={busyId === q.id}
                  onClick={() => handleResponse(q.id, true)}
                >
                  Mark accepted
                </button>
                <button
                  type="button"
                  className="btn soft"
                  disabled={busyId === q.id}
                  onClick={() => handleResponse(q.id, false)}
                >
                  Mark declined
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// Spec grouping for the redesigned page: customer value classification is
// the featured hero card; everything else is grouped by when it acts.
const DURING_CALL_TYPES: AutomationType[] = ["repeat_customer_id", "custom_knowledge", "urgent_escalation", "auto_quoting"];
const AFTER_CALL_TYPES: AutomationType[] = ["sms_follow_up", "job_reminders", "post_service_follow_up"];

export function AutomationsClient({
  initialCards,
  initialAlerts,
  initialEntries,
  initialQuotes,
  canManage,
  canResolveAlerts,
  loadError,
}: {
  initialCards: AutomationCardData[];
  initialAlerts: UrgentAlertRow[];
  initialEntries: KnowledgeEntryRow[];
  initialQuotes: QuoteRow[];
  canManage: boolean;
  canResolveAlerts: boolean;
  loadError?: string | null;
}) {
  const [cards, setCards] = useState(initialCards);
  const [alerts, setAlerts] = useState(initialAlerts);
  const [entries, setEntries] = useState(initialEntries);
  const [quotes, setQuotes] = useState(initialQuotes);
  const [togglingType, setTogglingType] = useState<AutomationType | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [lockedCard, setLockedCard] = useState<AutomationCardData | null>(null);

  async function refreshCards() {
    const result = await listAutomationCards();
    if (!("error" in result)) setCards(result);
  }

  async function refreshEntries() {
    const result = await listKnowledgeEntries();
    if (!("error" in result)) setEntries(result);
  }

  async function refreshQuotes() {
    const result = await listQuotes();
    if (!("error" in result)) setQuotes(result);
  }

  async function handleToggle(type: AutomationType, enabled: boolean) {
    setTogglingType(type);
    setToggleError(null);
    const result = await setAutomationEnabled(type, enabled);
    setTogglingType(null);
    if (result && "error" in result) {
      setToggleError(result.error);
      return;
    }
    await refreshCards();
  }

  async function handleResolveAlert(id: string) {
    const result = await resolveUrgentAlert(id);
    if (result && "error" in result) return;
    const refreshed = await listUrgentAlerts();
    if (!("error" in refreshed)) setAlerts(refreshed);
  }

  function renderFields(card: AutomationCardData) {
    switch (card.type) {
      case "sms_follow_up":
        return <SmsFollowUpFields card={card} canManage={canManage} onSaved={() => refreshCards()} />;
      case "job_reminders":
        return <JobRemindersFields card={card} canManage={canManage} onSaved={() => refreshCards()} />;
      case "post_service_follow_up":
        return <PostServiceFields card={card} canManage={canManage} onSaved={() => refreshCards()} />;
      case "urgent_escalation":
        return <UrgentEscalationFields card={card} canManage={canManage} onSaved={() => refreshCards()} />;
      case "customer_value":
        return <CustomerValueFields card={card} canManage={canManage} onSaved={() => refreshCards()} />;
      case "custom_knowledge":
        return <CustomKnowledgeFields entries={entries} canManage={canManage} onChanged={refreshEntries} />;
      case "repeat_customer_id":
        return (
          <p className="sub" style={{ marginTop: 0 }}>
            No settings needed — Ringly recognizes a returning caller by their phone number automatically. See the
            &quot;Returning&quot; badge and value tier on the Customer Base page.
          </p>
        );
      case "auto_quoting":
        return (
          <p className="sub" style={{ marginTop: 0 }}>
            No settings needed — prices come straight from the service prices you&apos;ve set in Business Knowledge.
            Generated quotes show up in the Quotes list below.
          </p>
        );
      default:
        return null;
    }
  }

  const featured = cards.find((c) => c.type === "customer_value");
  const duringCall = DURING_CALL_TYPES.map((t) => cards.find((c) => c.type === t)).filter(
    (c): c is AutomationCardData => Boolean(c),
  );
  const afterCall = AFTER_CALL_TYPES.map((t) => cards.find((c) => c.type === t)).filter(
    (c): c is AutomationCardData => Boolean(c),
  );
  const noAutomationsOnPlan = cards.length > 0 && cards.every((c) => !c.allowed);

  return (
    <>
      <div className="top">
        <div>
          <h1>Automations</h1>
          <p className="sub">
            Each automation works independently and runs even when you&apos;re not logged in.
          </p>
        </div>
        {noAutomationsOnPlan && (
          <div className="row" style={{ gap: 14 }}>
            <span className="sub" style={{ margin: 0 }}>
              Automations aren&apos;t on your plan yet.
            </span>
            <a className="btn" href="/billing">
              Upgrade in Billing
            </a>
          </div>
        )}
      </div>
      {loadError && (
        <p className="err" role="alert" style={{ marginBottom: 12 }}>
          {loadError}
        </p>
      )}
      <AlertsBanner alerts={alerts} canResolve={canResolveAlerts} onResolve={handleResolveAlert} />
      <QuotesPanel quotes={quotes} canManage={canManage} onChanged={refreshQuotes} />
      {toggleError && (
        <p className="err" role="alert" style={{ marginBottom: 12 }}>
          {toggleError}
        </p>
      )}

      {featured && (
        <FeaturedCard
          card={featured}
          canManage={canManage}
          toggling={togglingType === featured.type}
          onToggle={(enabled) => handleToggle(featured.type, enabled)}
          onLockedClick={() => setLockedCard(featured)}
        >
          {renderFields(featured)}
        </FeaturedCard>
      )}

      {duringCall.length > 0 && (
        <>
          <h2 style={{ margin: "28px 0 12px" }}>During the call</h2>
          <div className="card" style={{ padding: 0, marginBottom: 24 }}>
            {duringCall.map((card, i) => (
              <AutomationRow
                key={card.type}
                card={card}
                canManage={canManage}
                toggling={togglingType === card.type}
                isLast={i === duringCall.length - 1}
                onToggle={(enabled) => handleToggle(card.type, enabled)}
                onLockedClick={() => setLockedCard(card)}
              >
                {renderFields(card)}
              </AutomationRow>
            ))}
          </div>
        </>
      )}

      {afterCall.length > 0 && (
        <>
          <h2 style={{ margin: "28px 0 12px" }}>After the call</h2>
          <div className="card" style={{ padding: 0 }}>
            {afterCall.map((card, i) => (
              <AutomationRow
                key={card.type}
                card={card}
                canManage={canManage}
                toggling={togglingType === card.type}
                isLast={i === afterCall.length - 1}
                onToggle={(enabled) => handleToggle(card.type, enabled)}
                onLockedClick={() => setLockedCard(card)}
              >
                {renderFields(card)}
              </AutomationRow>
            ))}
          </div>
        </>
      )}

      <UpgradePopup
        open={lockedCard !== null}
        featureName={lockedCard?.label ?? ""}
        reasonText={lockedCard?.description ?? ""}
        currentPlanId={lockedCard?.currentPlanId ?? "free"}
        minPlanId={lockedCard?.minPlanId ?? "growth"}
        benefits={[]}
        onClose={() => setLockedCard(null)}
      />
    </>
  );
}
