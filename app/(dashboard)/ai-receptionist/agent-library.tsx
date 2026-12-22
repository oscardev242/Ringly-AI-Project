"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createBuilderAgent,
  deleteBuilderAgent,
  duplicateBuilderAgent,
  importExistingAgent,
  listBusinessAgents,
  listImportableAgents,
  publishBuilderAgent,
  setActiveAgentForCalls,
  updateBuilderAgent,
  type BusinessAgentRow,
} from "@/lib/actions/agents";
import { DEFAULT_BUILDER_CONFIG, type AgentBuilderConfig } from "@/lib/retell-agent-config";
import type { RetellVoice } from "@/lib/retell";
import type { PlanId } from "@/lib/plans";
import { UpgradePopup } from "@/components/upgrade-popup";

type ImportableAgent = { agentId: string; name: string | null; voiceName: string | null };

const BUSINESS_TYPES = ["plumbing", "electrical", "hvac", "roofing", "locksmith", "pest_control", "other"] as const;

function fieldsFrom(config: Partial<AgentBuilderConfig> | null | undefined, fallbackName: string, fallbackVoiceId: string) {
  const c = config?.kind === "builder" ? config : {};
  return {
    agentName: c.agentName ?? fallbackName,
    businessType: c.businessType ?? DEFAULT_BUILDER_CONFIG.businessType,
    personality: c.personality ?? DEFAULT_BUILDER_CONFIG.personality,
    voiceId: c.voiceId ?? fallbackVoiceId,
    voiceSpeed: c.voiceSpeed ?? DEFAULT_BUILDER_CONFIG.voiceSpeed,
    language: c.language ?? DEFAULT_BUILDER_CONFIG.language,
    welcomeMessage: c.welcomeMessage ?? DEFAULT_BUILDER_CONFIG.welcomeMessage,
    systemPrompt: c.systemPrompt ?? DEFAULT_BUILDER_CONFIG.systemPrompt,
    knowledgeFaqs: c.knowledgeFaqs ?? DEFAULT_BUILDER_CONFIG.knowledgeFaqs,
    bookingBehavior: c.bookingBehavior ?? DEFAULT_BUILDER_CONFIG.bookingBehavior,
    leadCaptureBehavior: c.leadCaptureBehavior ?? DEFAULT_BUILDER_CONFIG.leadCaptureBehavior,
    transferBehavior: c.transferBehavior ?? DEFAULT_BUILDER_CONFIG.transferBehavior,
    transferNumber: c.transferNumber ?? "",
    emergencyHandling: c.emergencyHandling ?? DEFAULT_BUILDER_CONFIG.emergencyHandling,
    callEndingBehavior: c.callEndingBehavior ?? DEFAULT_BUILDER_CONFIG.callEndingBehavior,
  };
}

function AgentForm({
  voices,
  editingAgent,
  onDone,
  onCancel,
}: {
  voices: RetellVoice[];
  editingAgent: BusinessAgentRow | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [fields, setFields] = useState(() =>
    fieldsFrom(editingAgent?.config, editingAgent?.name ?? "New agent", editingAgent?.voiceId ?? voices[0]?.voice_id ?? ""),
  );
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof fields>(key: K, value: (typeof fields)[K]) {
    setFields((f) => ({ ...f, [key]: value }));
  }

  function submit() {
    if (!fields.agentName.trim() || !fields.voiceId) {
      setError("Name and voice are required.");
      return;
    }
    setError(null);
    const payload: Partial<AgentBuilderConfig> = {
      ...fields,
      transferNumber: fields.transferNumber.trim() || null,
    };
    startTransition(async () => {
      try {
        const res = editingAgent
          ? await updateBuilderAgent(editingAgent.id, payload)
          : await createBuilderAgent(payload);
        if (res && "error" in res) {
          setError(res.error);
          return;
        }
        onDone();
      } catch {
        setError("Couldn't reach the server. Check your connection and try again.");
      }
    });
  }

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="g2">
        <label className="field">
          <span>Agent name</span>
          <input value={fields.agentName} onChange={(e) => set("agentName", e.target.value)} />
        </label>
        <label className="field">
          <span>Business type</span>
          <select value={fields.businessType} onChange={(e) => set("businessType", e.target.value)}>
            {BUSINESS_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.replace("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Voice</span>
          <select value={fields.voiceId} onChange={(e) => set("voiceId", e.target.value)}>
            {voices.map((v) => (
              <option key={v.voice_id} value={v.voice_id}>
                {v.voice_name} ({v.gender})
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Voice speed ({fields.voiceSpeed.toFixed(2)}x)</span>
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            value={fields.voiceSpeed}
            onChange={(e) => set("voiceSpeed", Number(e.target.value))}
          />
        </label>
      </div>

      <label className="field">
        <span>Personality</span>
        <textarea rows={2} value={fields.personality} onChange={(e) => set("personality", e.target.value)} />
      </label>
      <label className="field">
        <span>Welcome message</span>
        <input value={fields.welcomeMessage} onChange={(e) => set("welcomeMessage", e.target.value)} />
      </label>
      <label className="field">
        <span>What it should do on a call</span>
        <textarea rows={2} value={fields.systemPrompt} onChange={(e) => set("systemPrompt", e.target.value)} />
      </label>
      <label className="field">
        <span>Business knowledge and FAQs</span>
        <textarea
          rows={3}
          value={fields.knowledgeFaqs}
          onChange={(e) => set("knowledgeFaqs", e.target.value)}
          placeholder="Prices, policies, common questions — plain text, the agent reads this verbatim."
        />
      </label>
      <label className="field">
        <span>Booking behavior</span>
        <textarea rows={2} value={fields.bookingBehavior} onChange={(e) => set("bookingBehavior", e.target.value)} />
      </label>
      <label className="field">
        <span>Lead capture behavior</span>
        <textarea
          rows={2}
          value={fields.leadCaptureBehavior}
          onChange={(e) => set("leadCaptureBehavior", e.target.value)}
        />
      </label>
      <div className="g2">
        <label className="field">
          <span>Transfer behavior</span>
          <textarea rows={2} value={fields.transferBehavior} onChange={(e) => set("transferBehavior", e.target.value)} />
        </label>
        <label className="field">
          <span>Transfer number (optional)</span>
          <input
            value={fields.transferNumber}
            onChange={(e) => set("transferNumber", e.target.value)}
            placeholder="+1..."
          />
        </label>
      </div>
      <label className="field">
        <span>Emergency handling</span>
        <textarea rows={2} value={fields.emergencyHandling} onChange={(e) => set("emergencyHandling", e.target.value)} />
      </label>
      <label className="field">
        <span>Ending the call</span>
        <textarea
          rows={2}
          value={fields.callEndingBehavior}
          onChange={(e) => set("callEndingBehavior", e.target.value)}
        />
      </label>

      {error && <p className="err" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" type="submit" disabled={isPending}>
          {isPending ? "Saving…" : editingAgent ? "Save changes" : "Create in Retell"}
        </button>
        <button className="btn soft" type="button" onClick={onCancel} disabled={isPending}>
          Cancel
        </button>
      </div>
      {editingAgent?.isPublished && (
        <p className="sub">
          This agent is published — saving creates a new draft version in Retell rather than changing the live one.
        </p>
      )}
    </form>
  );
}

function AgentRow({
  agent,
  voices,
  onChanged,
  isActive,
  onUseForCalls,
}: {
  agent: BusinessAgentRow;
  voices: RetellVoice[];
  onChanged: () => void;
  isActive: boolean;
  onUseForCalls: () => Promise<{ error: string } | undefined>;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  function run(action: () => Promise<{ error: string } | undefined>) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await action();
        if (res && "error" in res) {
          setError(res.error);
          return;
        }
        onChanged();
      } catch {
        // A network-level failure (dropped connection, aborted request) throws
        // instead of returning {error}. Without this, the button would just
        // revert with no message, looking like a no-op.
        setError("Couldn't reach the server. Check your connection and try again.");
      }
    });
  }

  if (editing) {
    return (
      <div className="card" style={{ background: "var(--bg-soft, #f8f8fb)" }}>
        <AgentForm
          voices={voices}
          editingAgent={agent}
          onDone={() => {
            setEditing(false);
            onChanged();
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <div className="conn">
      <span className="ico" aria-hidden="true">
        •
      </span>
      <div>
        <b>{agent.name ?? "Untitled agent"}</b>
        {isActive && <span className="chip ok" style={{ marginLeft: 6 }}>Connected</span>}
        <br />
        <span className="sub">
          {agent.status === "error"
            ? agent.lastError ?? "Error"
            : agent.isPublished
              ? `Published — v${agent.publishedVersion}`
              : `Draft — v${agent.latestVersion}`}
        </span>
      </div>
      <div className="row">
        {!isActive && (
          <button className="btn soft" type="button" disabled={isPending} onClick={() => run(onUseForCalls)}>
            {isPending ? "Connecting…" : "Use for calls"}
          </button>
        )}
        <button className="btn soft" type="button" disabled={isPending} onClick={() => setEditing(true)}>
          Edit
        </button>
        {!agent.isPublished && (
          <button
            className="btn soft"
            type="button"
            disabled={isPending}
            onClick={() => run(() => publishBuilderAgent(agent.id))}
          >
            Publish
          </button>
        )}
        <button
          className="btn soft"
          type="button"
          disabled={isPending}
          onClick={() => run(() => duplicateBuilderAgent(agent.id))}
        >
          Duplicate
        </button>
        <button
          className="btn soft"
          type="button"
          disabled={isPending}
          onClick={() => {
            if (!confirm(`Delete "${agent.name ?? "this agent"}"? This also deletes it from Retell.`)) return;
            run(() => deleteBuilderAgent(agent.id));
          }}
        >
          Delete
        </button>
      </div>
      {error && (
        <p className="err" role="alert" style={{ gridColumn: "1 / -1" }}>
          {error}
        </p>
      )}
    </div>
  );
}

function ImportRow({
  agent,
  onImported,
  allowCustomAgents,
  onLocked,
}: {
  agent: ImportableAgent;
  onImported: () => void;
  allowCustomAgents: boolean;
  onLocked: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="conn">
      <span className="ico" aria-hidden="true">
        •
      </span>
      <div>
        <b>{agent.name ?? agent.agentId}</b>
        <br />
        <span className="sub">{agent.voiceName ?? "Unknown voice"} — created directly in Retell</span>
      </div>
      <div className="row">
        <button
          className="btn soft"
          type="button"
          disabled={isPending}
          onClick={() => {
            if (!allowCustomAgents) {
              onLocked();
              return;
            }
            startTransition(async () => {
              try {
                const res = await importExistingAgent(agent.agentId);
                if (res && "error" in res) {
                  setError(res.error);
                  return;
                }
                onImported();
              } catch {
                setError("Couldn't reach the server. Check your connection and try again.");
              }
            });
          }}
        >
          {isPending ? "Importing…" : "Import"}
        </button>
      </div>
      {error && (
        <p className="err" role="alert" style={{ gridColumn: "1 / -1" }}>
          {error}
        </p>
      )}
    </div>
  );
}

export function AgentLibrary({
  initialAgents,
  initialImportable,
  voices,
  allowCustomAgents,
  currentPlanId,
  customAgentMinPlan,
  activeAgentId,
}: {
  initialAgents: BusinessAgentRow[];
  initialImportable: ImportableAgent[];
  voices: RetellVoice[];
  allowCustomAgents: boolean;
  currentPlanId: PlanId;
  customAgentMinPlan: PlanId;
  activeAgentId: string | null;
}) {
  const router = useRouter();
  const [agents, setAgents] = useState(initialAgents);
  const [importable, setImportable] = useState(initialImportable);
  // initialAgents/initialImportable only seed state on mount — a plain prop
  // change (e.g. another section's router.refresh() after switching which
  // agent is active) wouldn't otherwise reach this already-mounted
  // component, leaving it showing stale data until its own refresh() runs.
  useEffect(() => setAgents(initialAgents), [initialAgents]);
  useEffect(() => setImportable(initialImportable), [initialImportable]);
  const [creating, setCreating] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [, startTransition] = useTransition();

  function refresh() {
    startTransition(async () => {
      const [agentsRes, importableRes] = await Promise.all([listBusinessAgents(), listImportableAgents()]);
      if (!("error" in agentsRes)) setAgents(agentsRes);
      if (!("error" in importableRes)) setImportable(importableRes);
    });
    router.refresh();
  }

  return (
    <section className="card">
      <div className="split">
        <h2>Agent library</h2>
        {!creating && (
          <button
            className="btn soft"
            type="button"
            onClick={() => (allowCustomAgents ? setCreating(true) : setShowUpgrade(true))}
          >
            Create new agent
          </button>
        )}
      </div>
      <p className="sub" style={{ marginBottom: 14 }}>
        Every business can hold more than one receptionist — create, publish and assign them independently.
      </p>

      {creating && (
        <div className="card" style={{ background: "var(--bg-soft, #f8f8fb)", marginBottom: 14 }}>
          <AgentForm
            voices={voices}
            editingAgent={null}
            onDone={() => {
              setCreating(false);
              refresh();
            }}
            onCancel={() => setCreating(false)}
          />
        </div>
      )}

      {agents.length === 0 ? (
        <p className="empty">No agents yet — create one above.</p>
      ) : (
        <div className="rows">
          {agents.map((a) => (
            <AgentRow
              key={a.id}
              agent={a}
              voices={voices}
              onChanged={refresh}
              isActive={a.id === activeAgentId}
              onUseForCalls={() => setActiveAgentForCalls(a.id)}
            />
          ))}
        </div>
      )}

      {importable.length > 0 && (
        <>
          <h3 style={{ marginTop: 18, marginBottom: 4 }}>Agents in Retell not yet connected</h3>
          <div className="rows">
            {importable.map((a) => (
              <ImportRow
                key={a.agentId}
                agent={a}
                onImported={refresh}
                allowCustomAgents={allowCustomAgents}
                onLocked={() => setShowUpgrade(true)}
              />
            ))}
          </div>
        </>
      )}
      <UpgradePopup
        open={showUpgrade}
        featureName="Custom voice agents"
        reasonText="Custom voice-agent creation isn't included on your current plan."
        currentPlanId={currentPlanId}
        minPlanId={customAgentMinPlan}
        benefits={["Build and customise your own AI voice agent", "Full control over personality, prompts and behaviour"]}
        onClose={() => setShowUpgrade(false)}
      />
    </section>
  );
}
