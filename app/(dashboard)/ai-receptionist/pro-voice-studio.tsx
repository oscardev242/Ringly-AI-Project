"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createBuilderAgent,
  listBusinessAgents,
  publishBuilderAgent,
  setActiveAgentForCalls,
  updateBuilderAgent,
  type BusinessAgentRow,
} from "@/lib/actions/agents";
import { DEFAULT_BUILDER_CONFIG, type AgentBuilderConfig } from "@/lib/retell-agent-config";
import type { PremiumVoiceOption } from "@/lib/actions/phone";
import type { PlanId } from "@/lib/plans";
import { UpgradePopup } from "@/components/upgrade-popup";

const TABS = ["Voice", "Personality", "Delivery", "Pronunciation", "Conversation"] as const;
type Tab = (typeof TABS)[number];

const AMBIENT_SOUNDS = [
  { value: "", label: "None" },
  { value: "call-center", label: "Call center" },
  { value: "coffee-shop", label: "Coffee shop" },
  { value: "convention-hall", label: "Convention hall" },
  { value: "summer-outdoor", label: "Summer outdoor" },
  { value: "mountain-outdoor", label: "Mountain outdoor" },
  { value: "static-noise", label: "Static noise" },
] as const;

const PERSONALITY_TRAITS = ["Warm", "Professional", "Efficient", "Playful", "Formal", "Empathetic", "Confident", "Patient"];

function fieldsFrom(
  config: Partial<AgentBuilderConfig> | Record<string, unknown> | null | undefined,
  fallbackName: string,
  fallbackVoiceId: string,
  fallbackVoiceName: string,
) {
  const c = config && (config as AgentBuilderConfig).kind === "builder" ? (config as AgentBuilderConfig) : ({} as Partial<AgentBuilderConfig>);
  return {
    agentName: c.agentName ?? fallbackName,
    personality: c.personality ?? DEFAULT_BUILDER_CONFIG.personality,
    voiceId: c.voiceId ?? fallbackVoiceId,
    voiceName: c.voiceName ?? fallbackVoiceName,
    voiceSpeed: c.voiceSpeed ?? DEFAULT_BUILDER_CONFIG.voiceSpeed,
    voiceTemperature: c.voiceTemperature ?? DEFAULT_BUILDER_CONFIG.voiceTemperature,
    responsiveness: c.responsiveness ?? DEFAULT_BUILDER_CONFIG.responsiveness,
    interruptionSensitivity: c.interruptionSensitivity ?? DEFAULT_BUILDER_CONFIG.interruptionSensitivity,
    enableBackchannel: c.enableBackchannel ?? DEFAULT_BUILDER_CONFIG.enableBackchannel,
    ambientSound: c.ambientSound ?? DEFAULT_BUILDER_CONFIG.ambientSound,
    pronunciationNotes: c.pronunciationNotes ?? DEFAULT_BUILDER_CONFIG.pronunciationNotes,
    pronunciationDictionary: c.pronunciationDictionary ?? DEFAULT_BUILDER_CONFIG.pronunciationDictionary,
  };
}

type Fields = ReturnType<typeof fieldsFrom>;

function isVoiceProfile(a: BusinessAgentRow): boolean {
  const c = a.config as AgentBuilderConfig | null;
  return Boolean(c && c.kind === "builder" && !c.standardVoiceSlot);
}

export function ProVoiceStudio({
  initialAgents,
  premiumVoices,
  allowed,
  currentPlanId,
  minPlanId,
  activeAgentId,
}: {
  initialAgents: BusinessAgentRow[];
  premiumVoices: PremiumVoiceOption[];
  allowed: boolean;
  currentPlanId: PlanId;
  minPlanId: PlanId;
  activeAgentId: string | null;
}) {
  const router = useRouter();
  const [agents, setAgents] = useState(() => initialAgents.filter(isVoiceProfile));
  // Same staleness fix as AgentLibrary — a router.refresh() triggered by
  // Standard voices or Agent Library picking a different active agent should
  // still reach this already-mounted component's profile list and tabs.
  useEffect(() => setAgents(initialAgents.filter(isVoiceProfile)), [initialAgents]);
  const defaultVoice = premiumVoices[0];
  const [selectedId, setSelectedId] = useState<string | null>(agents[0]?.id ?? null);
  const selected = agents.find((a) => a.id === selectedId) ?? null;
  const [fields, setFields] = useState<Fields>(() =>
    fieldsFrom(selected?.config, "Everyday calls", defaultVoice?.voiceId ?? "", defaultVoice?.name ?? ""),
  );
  const [tab, setTab] = useState<Tab>("Voice");
  const [gender, setGender] = useState<"all" | "male" | "female">("all");
  const [accent, setAccent] = useState<"all" | "American" | "Australian" | "British">("all");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [pendingVoiceId, setPendingVoiceId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!isPending) setPendingVoiceId(null);
  }, [isPending]);

  // The voice actually wired to take calls right now, independent of
  // whichever profile is open for editing — matches Standard voices'
  // "Connected" badge, which is likewise independent of local UI state.
  const activeProfileVoiceId = agents.find((a) => a.id === activeAgentId)?.voiceId ?? null;

  const filteredVoices = useMemo(
    () =>
      premiumVoices.filter(
        (v) => (gender === "all" || v.gender === gender) && (accent === "all" || v.accent === accent),
      ),
    [premiumVoices, gender, accent],
  );

  function set<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((f) => ({ ...f, [key]: value }));
  }

  function selectProfile(id: string | null) {
    setSelectedId(id);
    const agent = agents.find((a) => a.id === id) ?? null;
    setFields(fieldsFrom(agent?.config, "New profile", defaultVoice?.voiceId ?? "", defaultVoice?.name ?? ""));
    setError(null);
    setTab("Voice");
  }

  function playVoice(v: PremiumVoiceOption) {
    if (!v.previewAudioUrl) return;
    audioRef.current?.pause();
    const audio = new Audio(v.previewAudioUrl);
    audioRef.current = audio;
    audio.onended = () => setPlayingId(null);
    audio.onerror = () => setPlayingId(null);
    setPlayingId(v.voiceId);
    audio.play().catch(() => setPlayingId(null));
  }

  function save(publish: boolean, override?: Partial<Fields>) {
    if (!allowed) {
      setShowUpgrade(true);
      return;
    }
    const f = override ? { ...fields, ...override } : fields;
    if (!f.agentName.trim()) {
      setError("Give this profile a name first.");
      return;
    }
    if (!f.voiceId) {
      setError("Choose a voice first.");
      return;
    }
    setError(null);
    if (override) setFields(f);
    const previousIds = new Set(agents.map((a) => a.id));
    startTransition(async () => {
      try {
        const res = selected ? await updateBuilderAgent(selected.id, f) : await createBuilderAgent(f);
        if (res && "error" in res) {
          setError(res.error);
          return;
        }
        let refreshedResult = await listBusinessAgents();
        if ("error" in refreshedResult) {
          setError(refreshedResult.error);
          return;
        }
        let refreshed = refreshedResult.filter(isVoiceProfile);
        const rowId = selected ? selected.id : refreshed.find((a) => !previousIds.has(a.id))?.id;
        if (publish && rowId) {
          const publishRes = await publishBuilderAgent(rowId);
          if (publishRes && "error" in publishRes) {
            setAgents(refreshed);
            setError(publishRes.error);
            return;
          }
          const activeRes = await setActiveAgentForCalls(rowId);
          if (activeRes && "error" in activeRes) {
            setAgents(refreshed);
            setError(activeRes.error);
            return;
          }
          refreshedResult = await listBusinessAgents();
          if (!("error" in refreshedResult)) refreshed = refreshedResult.filter(isVoiceProfile);
        }
        setAgents(refreshed);
        if (rowId) setSelectedId(rowId);
        if (publish) router.refresh();
      } catch {
        // A network-level failure (dropped connection, aborted request) throws
        // instead of returning {error}. Without this, the row/footer would
        // just revert to "Use" with no message, looking like a no-op.
        setError("Couldn't reach the server. Check your connection and try again.");
      }
    });
  }

  // One-click "Use" per voice, matching Standard voices: pick this voice for
  // the open profile and immediately save, publish and connect it.
  function useVoice(v: PremiumVoiceOption) {
    setPendingVoiceId(v.voiceId);
    save(true, { voiceId: v.voiceId, voiceName: v.name, agentName: fields.agentName.trim() || "Everyday calls" });
  }

  return (
    <section className="card" style={{ padding: 0, overflow: "hidden" }}>
      <div
        style={{
          padding: 24,
          background: "linear-gradient(90deg, var(--violet-dark) 0%, var(--violet) 55%, var(--bright) 100%)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h2 style={{ margin: 0, color: "#fff" }}>Pro Voice Studio</h2>
            <span
              style={{
                background: "#fff",
                color: "var(--violet-dark, #4b2e9e)",
                borderRadius: 999,
                padding: "2px 10px",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Pro
            </span>
          </div>
          <p style={{ margin: "8px 0 0", color: "rgba(255,255,255,0.85)", maxWidth: 460 }}>
            Build your own receptionist voice: how it sounds, how it says your words and how it handles each kind of
            call.
          </p>
        </div>
        {!allowed && (
          <button className="btn" type="button" style={{ background: "#fff", color: "var(--violet-dark, #4b2e9e)" }} onClick={() => setShowUpgrade(true)}>
            Upgrade to Pro
          </button>
        )}
      </div>

      <div style={{ padding: 24 }}>
        <div className="split" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Your voice profiles</h3>
          <button className="btn soft" type="button" onClick={() => selectProfile(null)}>
            New profile
          </button>
        </div>

        {agents.length > 0 && (
          <div className="row" style={{ gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
            {agents.map((a) => (
              <button
                key={a.id}
                type="button"
                className="card"
                onClick={() => selectProfile(a.id)}
                style={{
                  padding: "10px 14px",
                  textAlign: "left",
                  cursor: "pointer",
                  border: a.id === selectedId ? "2px solid var(--violet, #6d3cf2)" : "1px solid var(--border, #e4e2f3)",
                  minWidth: 150,
                }}
              >
                <b>{a.name ?? "Untitled profile"}</b>
                {a.id === activeAgentId && <span className="chip ok" style={{ marginLeft: 6 }}>Connected</span>}
                <br />
                <span className="sub">Voice: {(a.voiceId && premiumVoices.find((v) => v.voiceId === a.voiceId)?.name) || "Custom"}</span>
              </button>
            ))}
          </div>
        )}

        <div className="seg" role="tablist" style={{ marginBottom: 18 }}>
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>

        {tab === "Voice" && (
          <div>
            <div className="g2" style={{ marginBottom: 16 }}>
              <label className="field">
                <span>Profile name</span>
                <input value={fields.agentName} onChange={(e) => set("agentName", e.target.value)} />
              </label>
              <label className="field">
                <span>Gender</span>
                <select value={gender} onChange={(e) => setGender(e.target.value as typeof gender)}>
                  <option value="all">Male and female</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
              <label className="field">
                <span>Accent</span>
                <select value={accent} onChange={(e) => setAccent(e.target.value as typeof accent)}>
                  <option value="all">All accents</option>
                  <option value="American">American</option>
                  <option value="Australian">Australian</option>
                  <option value="British">British</option>
                </select>
              </label>
            </div>

            {filteredVoices.length === 0 ? (
              <p className="empty">Couldn&apos;t load premium voices from Retell right now.</p>
            ) : (
              <div className="rows">
                {filteredVoices.map((v) => (
                  <div className="conn" key={v.voiceId}>
                    <button
                      type="button"
                      className="play"
                      aria-label={playingId === v.voiceId ? `Playing ${v.name}` : `Play ${v.name}`}
                      onClick={() => playVoice(v)}
                    >
                      {playingId === v.voiceId ? (
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <rect x="6" y="5" width="4" height="14" rx="1" />
                          <rect x="14" y="5" width="4" height="14" rx="1" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M7 4.5v15l13-7.5-13-7.5z" />
                        </svg>
                      )}
                    </button>
                    <div>
                      <b>{v.name}</b>
                      <br />
                      <span className="sub">
                        {v.accent} {v.gender}, {v.descriptor}
                      </span>
                    </div>
                    <div className="row">
                      {activeProfileVoiceId === v.voiceId ? (
                        <span className="chip ok">Connected</span>
                      ) : (
                        <button className="btn soft" type="button" disabled={isPending} onClick={() => useVoice(v)}>
                          {pendingVoiceId === v.voiceId ? "Using…" : "Use"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "Personality" && (
          <div>
            <label className="field" style={{ marginBottom: 14 }}>
              <span>How it should come across</span>
              <textarea rows={3} value={fields.personality} onChange={(e) => set("personality", e.target.value)} />
            </label>
            <span className="sub">Quick traits — click to add to the description above</span>
            <div className="tags" style={{ marginTop: 8 }}>
              {PERSONALITY_TRAITS.map((trait) => (
                <button
                  key={trait}
                  type="button"
                  className="chip"
                  onClick={() => set("personality", fields.personality.includes(trait) ? fields.personality : `${fields.personality.trim()} ${trait}.`.trim())}
                >
                  {trait}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "Delivery" && (
          <div className="g2">
            <label className="field">
              <span>Speed ({fields.voiceSpeed.toFixed(2)}x)</span>
              <input type="range" min={0.5} max={2} step={0.05} value={fields.voiceSpeed} onChange={(e) => set("voiceSpeed", Number(e.target.value))} />
            </label>
            <label className="field">
              <span>Expressiveness ({fields.voiceTemperature.toFixed(2)})</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={fields.voiceTemperature}
                onChange={(e) => set("voiceTemperature", Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Responsiveness ({fields.responsiveness.toFixed(2)})</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={fields.responsiveness}
                onChange={(e) => set("responsiveness", Number(e.target.value))}
              />
            </label>
          </div>
        )}

        {tab === "Pronunciation" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <label className="field">
              <span>General reading notes</span>
              <textarea
                rows={3}
                value={fields.pronunciationNotes}
                onChange={(e) => set("pronunciationNotes", e.target.value)}
                placeholder="e.g. read phone numbers digit by digit"
              />
            </label>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>Exact pronunciations</span>
                <button
                  type="button"
                  className="btn soft"
                  onClick={() =>
                    set("pronunciationDictionary", [
                      ...fields.pronunciationDictionary,
                      { word: "", alphabet: "ipa", phoneme: "" },
                    ])
                  }
                >
                  + Add word
                </button>
              </div>
              <p style={{ fontSize: 13, color: "var(--muted, #666)", marginTop: 0 }}>
                For a specific word or name the voice mispronounces — a company name, a street, a hard-to-say
                customer name. Applied by the voice itself, not just read as an instruction. Which alphabets work
                depends on the selected voice.
              </p>
              {fields.pronunciationDictionary.length === 0 && (
                <p style={{ fontSize: 13, color: "var(--muted, #666)" }}>No exact pronunciations added yet.</p>
              )}
              {fields.pronunciationDictionary.map((entry, i) => (
                <div
                  key={i}
                  style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}
                >
                  <input
                    style={{ flex: 2 }}
                    placeholder="Word or phrase"
                    value={entry.word}
                    onChange={(e) =>
                      set(
                        "pronunciationDictionary",
                        fields.pronunciationDictionary.map((row, j) =>
                          j === i ? { ...row, word: e.target.value } : row,
                        ),
                      )
                    }
                  />
                  <select
                    style={{ flex: 1 }}
                    value={entry.alphabet}
                    onChange={(e) =>
                      set(
                        "pronunciationDictionary",
                        fields.pronunciationDictionary.map((row, j) =>
                          j === i ? { ...row, alphabet: e.target.value as typeof row.alphabet } : row,
                        ),
                      )
                    }
                  >
                    <option value="ipa">IPA</option>
                    <option value="cmu">CMU</option>
                    <option value="pinyin">Pinyin</option>
                    <option value="jyutping">Jyutping</option>
                  </select>
                  <input
                    style={{ flex: 2 }}
                    placeholder="Phoneme, e.g. ˈæktʃuəli"
                    value={entry.phoneme}
                    onChange={(e) =>
                      set(
                        "pronunciationDictionary",
                        fields.pronunciationDictionary.map((row, j) =>
                          j === i ? { ...row, phoneme: e.target.value } : row,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="btn soft"
                    aria-label={`Remove ${entry.word || "entry"}`}
                    onClick={() =>
                      set(
                        "pronunciationDictionary",
                        fields.pronunciationDictionary.filter((_, j) => j !== i),
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "Conversation" && (
          <div className="g2">
            <label className="field">
              <span>How easily it's interrupted ({fields.interruptionSensitivity.toFixed(2)})</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={fields.interruptionSensitivity}
                onChange={(e) => set("interruptionSensitivity", Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Ambient call-center sound</span>
              <select value={fields.ambientSound ?? ""} onChange={(e) => set("ambientSound", e.target.value || null)}>
                {AMBIENT_SOUNDS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="conn">
              <div>
                <b>Backchannel acknowledgements</b>
                <br />
                <span className="sub">Lets it say &quot;mm-hm&quot; / &quot;got it&quot; while listening.</span>
              </div>
              <div className="row">
                <input
                  type="checkbox"
                  className="sw"
                  role="switch"
                  aria-label="Backchannel acknowledgements"
                  checked={fields.enableBackchannel}
                  onChange={(e) => set("enableBackchannel", e.target.checked)}
                />
              </div>
            </div>
          </div>
        )}

        {error && (
          <p className="err" role="alert" style={{ marginTop: 14 }}>
            {error}
          </p>
        )}

        <div className="split" style={{ marginTop: 20, alignItems: "center" }}>
          <span className="sub">
            {!allowed
              ? "Look around freely. Saving needs the Pro plan."
              : selected?.id === activeAgentId
                ? "This profile is connected and taking calls."
                : "This profile isn't connected yet."}
          </span>
          <div className="row">
            <button className="btn soft" type="button" disabled={isPending} onClick={() => save(false)}>
              {isPending ? "Saving…" : "Save profile"}
            </button>
            <button className="btn" type="button" disabled={isPending} onClick={() => save(true)}>
              {isPending ? "Saving…" : "Use for calls"}
            </button>
          </div>
        </div>
      </div>

      <UpgradePopup
        open={showUpgrade}
        featureName="Pro Voice Studio"
        reasonText="Building and saving a custom voice profile isn't included on your current plan."
        currentPlanId={currentPlanId}
        minPlanId={minPlanId}
        benefits={["Pick from 12 premium receptionist voices", "Tune personality, delivery, pronunciation and conversation style"]}
        onClose={() => setShowUpgrade(false)}
      />
    </section>
  );
}
