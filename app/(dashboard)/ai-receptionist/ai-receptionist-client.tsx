"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { WebCallTest } from "../integrations/web-call-test";
import type { RetellVoice } from "@/lib/retell";
import { useStandardVoice, type BusinessAgentRow } from "@/lib/actions/agents";
import type { PremiumVoiceOption } from "@/lib/actions/phone";
import type { PlanId } from "@/lib/plans";
import { ProVoiceStudio } from "./pro-voice-studio";
import { getVoiceCopy } from "@/lib/voice-copy";

const TONES = ["Friendly", "Professional", "Brief"] as const;
type Tone = (typeof TONES)[number];

const DEFAULT_WORDS = ["billing", "refund", "emergency", "complaint"];

export function AiReceptionistClient({
  businessName,
  greeting,
  opensAt,
  closesAt,
  voices,
  agentActive,
  activeVoiceId,
  proVoiceStudio,
}: {
  businessName: string;
  greeting: string;
  opensAt: string;
  closesAt: string;
  voices: RetellVoice[];
  agentActive: boolean;
  activeVoiceId: string | null;
  proVoiceStudio: {
    initialAgents: BusinessAgentRow[];
    premiumVoices: PremiumVoiceOption[];
    allowed: boolean;
    currentPlanId: PlanId;
    minPlanId: PlanId;
    activeAgentId: string | null;
  };
}) {
  const router = useRouter();
  const [tone, setTone] = useState<Tone>("Friendly");
  const [words, setWords] = useState(DEFAULT_WORDS);
  const [newWord, setNewWord] = useState("");
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [switchingVoiceId, setSwitchingVoiceId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [, startVoiceTransition] = useTransition();
  const [aroundClock, setAroundClock] = useState(false);
  const [opens, setOpens] = useState(opensAt);
  const [closes, setCloses] = useState(closesAt);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  function useStandard(v: RetellVoice) {
    setVoiceError(null);
    setSwitchingVoiceId(v.voice_id);
    startVoiceTransition(async () => {
      try {
        const res = await useStandardVoice(v.voice_id, v.voice_name);
        if (res && "error" in res) {
          setVoiceError(res.error);
          return;
        }
        router.refresh();
      } catch {
        // A network-level failure (dropped connection, aborted request) throws
        // instead of returning {error}. Without this, the button would revert
        // to "Use" with no message — the request looked like it did nothing,
        // when it actually failed partway through.
        setVoiceError("Couldn't reach the server. Check your connection and try again.");
      } finally {
        setSwitchingVoiceId(null);
      }
    });
  }

  function playVoice(v: RetellVoice) {
    if (!v.preview_audio_url) return;
    audioRef.current?.pause();
    const audio = new Audio(v.preview_audio_url);
    audioRef.current = audio;
    audio.onended = () => setPlayingVoiceId(null);
    audio.onerror = () => setPlayingVoiceId(null);
    setPlayingVoiceId(v.voice_id);
    audio.play().catch(() => setPlayingVoiceId(null));
  }

  return (
    <div className="g2 wide">
      <div className="stack">
        <section className="card">
          <h2>How it answers</h2>
          <div className="field">
            <span>Business name</span>
            <input value={businessName} readOnly />
          </div>
          <label className="field">
            <span>Greeting</span>
            <textarea rows={2} defaultValue={greeting} />
          </label>
          <div className="field">
            <span>Tone in chats</span>
            <div className="seg" role="group">
              {TONES.map((t) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={t === tone}
                  onClick={() => setTone(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="card">
          <div className="split">
            <h2>Standard voices</h2>
            <span className="sub">Included on every plan</span>
          </div>
          {voices.length === 0 ? (
            <p className="empty" style={{ padding: "12px 0" }}>
              Couldn&apos;t load voices from Retell right now.
            </p>
          ) : (
            <div className="voice-rows">
              {voices.map((v) => {
                const copy = getVoiceCopy(v.voice_id);
                const isActive = activeVoiceId === v.voice_id;
                return (
                  <div className={`voice-card${isActive ? " active" : ""}`} key={v.voice_id}>
                    <button
                      type="button"
                      className="play"
                      aria-label={
                        playingVoiceId === v.voice_id ? `Playing ${v.voice_name}` : `Play ${v.voice_name}`
                      }
                      onClick={() => playVoice(v)}
                      disabled={!v.preview_audio_url}
                    >
                      {playingVoiceId === v.voice_id ? (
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
                      <div className="voice-name">
                        <b>{v.voice_name}</b>
                        <span className={`tag tag-${copy.tagColor}`}>{copy.tag}</span>
                      </div>
                      <p className="voice-desc">{copy.description}</p>
                      <div className="voice-chips">
                        <span className="chip">{v.gender}</span>
                        {copy.ageRange && <span className="chip">{copy.ageRange}</span>}
                        <span className="chip best">{copy.bestFor}</span>
                      </div>
                    </div>
                    <div className="row">
                      {isActive ? (
                        <span className="chip ok">In use</span>
                      ) : (
                        <button
                          className="btn soft"
                          type="button"
                          disabled={switchingVoiceId === v.voice_id}
                          onClick={() => useStandard(v)}
                        >
                          {switchingVoiceId === v.voice_id ? "Using…" : "Use"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {voiceError && (
            <p className="err" role="alert" style={{ marginTop: 10 }}>
              {voiceError}
            </p>
          )}
        </section>

        <ProVoiceStudio
          initialAgents={proVoiceStudio.initialAgents}
          premiumVoices={proVoiceStudio.premiumVoices}
          allowed={proVoiceStudio.allowed}
          currentPlanId={proVoiceStudio.currentPlanId}
          minPlanId={proVoiceStudio.minPlanId}
          activeAgentId={proVoiceStudio.activeAgentId}
        />

        <section className="card">
          <h2>When it answers</h2>
          <div className="conn" style={{ marginBottom: 14 }}>
            <span className="ico" aria-hidden="true">
              •
            </span>
            <div>
              <b>Around the clock</b>
              <br />
              <span className="sub">
                Off means Ringly only answers in the hours below.
              </span>
            </div>
            <div className="row">
              <input
                type="checkbox"
                className="sw"
                role="switch"
                aria-label="Around the clock"
                checked={aroundClock}
                onChange={(e) => setAroundClock(e.target.checked)}
              />
            </div>
          </div>
          {!aroundClock && (
            <div className="g2">
              <label className="field">
                <span>From</span>
                <input
                  type="time"
                  value={opens}
                  onChange={(e) => setOpens(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Until</span>
                <input
                  type="time"
                  value={closes}
                  onChange={(e) => setCloses(e.target.value)}
                />
              </label>
            </div>
          )}
        </section>

        <section className="card">
          <h2>When to fetch a person</h2>
          <p className="sub">
            Ringly hands over when someone mentions any of these.
          </p>
          <div className="tags">
            {words.map((w) => (
              <span className="chip" key={w}>
                {w}
                <button
                  type="button"
                  aria-label={`Remove ${w}`}
                  onClick={() => setWords((ws) => ws.filter((x) => x !== w))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <form
            className="add"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newWord.trim()) return;
              setWords((ws) => [...ws, newWord.trim()]);
              setNewWord("");
            }}
          >
            <input
              value={newWord}
              onChange={(e) => setNewWord(e.target.value)}
              placeholder='Add a word, like "allergic"'
              aria-label="Add a word"
            />
            <button className="btn soft" type="submit">
              Add
            </button>
          </form>
        </section>

        <p className="sub">
          These settings aren&apos;t wired to your live agent yet — the hours,
          tone and escalation words you set in Integrations (Set up) are what
          actually runs today. This page becomes the real editor once the
          agent-builder work lands.
        </p>
      </div>

      <div className="stack">
        <section className="card test">
          <h2>Test your receptionist</h2>
          <p className="sub" style={{ marginBottom: 14 }}>
            A real conversation with your actual configured agent — not a
            simulation.
          </p>
          {agentActive ? (
            <div className="rows">
              <WebCallTest />
            </div>
          ) : (
            <p className="empty">
              Set up the AI receptionist in Integrations first, then come back
              here to test it.
            </p>
          )}
        </section>

        <section className="card">
          <h2>Automations</h2>
          <div className="rows">
            <div className="conn">
              <span className="ico" aria-hidden="true">
                •
              </span>
              <div>
                <b>Missed-call text-back</b>
                <br />
                <span className="sub">
                  Not connected yet — needs a Twilio number and outbound SMS,
                  neither of which is set up.
                </span>
              </div>
            </div>
            <div className="conn">
              <span className="ico" aria-hidden="true">
                •
              </span>
              <div>
                <b>Appointment reminders</b>
                <br />
                <span className="sub">Same requirement as above — not connected yet.</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
