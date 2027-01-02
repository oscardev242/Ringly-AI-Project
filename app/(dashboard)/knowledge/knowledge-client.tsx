"use client";

import { useMemo, useState, useTransition } from "react";
import { BUSINESS_TYPES } from "@/app/(auth)/signup/plans";
import {
  askFromDraftKnowledge,
  type ChatMessage,
  type FaqDraft,
  type KnowledgeDraft,
  type ServiceDraft,
} from "@/lib/actions/knowledge-assistant";
import { saveBusinessKnowledge } from "@/lib/actions/business-knowledge";
import {
  addKnowledgeNote,
  deleteKnowledgeEntry,
  type KnowledgeEntryRow,
  type KnowledgeNotesStatus,
} from "@/lib/actions/knowledge-entries";
import { UpgradePopup } from "@/components/upgrade-popup";
import { getPlan } from "@/lib/plans";

const HINTS_BY_TYPE: Record<string, string[]> = {
  plumbing: [
    "How much is a call-out?",
    "What's your cancellation policy?",
    "Do you charge for quotes?",
  ],
  electrical: [
    "What do you charge for a safety inspection?",
    "Are you licensed and insured?",
    "What's your refund policy?",
  ],
  hvac: [
    "How much is a service call?",
    "Do you offer maintenance plans?",
    "What's your cancellation policy?",
  ],
  roofing: [
    "Do you give free quotes?",
    "What's your refund policy?",
    "Do you work with insurance claims?",
  ],
  locksmith: [
    "What do you charge for a car lockout?",
    "How fast can someone come out?",
    "Do you take new customers after hours?",
  ],
  pest_control: [
    "How much is a one-off treatment?",
    "What's included in a quote?",
    "What's your cancellation policy?",
  ],
  other: [
    "What do your prices range from?",
    "What's your cancellation policy?",
    "Where do I park?",
  ],
};

function priceLine(s: ServiceDraft): string {
  const from = s.from.trim();
  const to = s.to.trim();
  if (!from && !to) return "Priced on request";
  if (from === "0" && !to) return "Free";
  if (from && to && from !== to) return `A$${from} to A$${to}`;
  return `A$${from || to}`;
}

function emptyService(): ServiceDraft {
  return { name: "", from: "", to: "" };
}

function emptyFaq(): FaqDraft {
  return { question: "", answer: "" };
}

export function KnowledgeClient({
  businessName,
  initialDraft,
  loadError,
  canEdit,
  initialNotesStatus,
}: {
  businessName: string;
  initialDraft: KnowledgeDraft | null;
  loadError: string | null;
  canEdit: boolean;
  initialNotesStatus: KnowledgeNotesStatus | null;
}) {
  const [businessType, setBusinessType] = useState(initialDraft?.businessType ?? "other");
  const [whatYouDo, setWhatYouDo] = useState(initialDraft?.whatYouDo ?? "");
  const [address, setAddress] = useState(initialDraft?.address ?? "");
  const [suburb, setSuburb] = useState(initialDraft?.suburb ?? "");
  const [howToFind, setHowToFind] = useState(initialDraft?.howToFind ?? "");
  const [areas, setAreas] = useState(initialDraft?.areas ?? "");
  const [services, setServices] = useState<ServiceDraft[]>(
    initialDraft?.services.length ? initialDraft.services : [emptyService()],
  );
  const [booking, setBooking] = useState(initialDraft?.policies.booking ?? "");
  const [payment, setPayment] = useState(initialDraft?.policies.payment ?? "");
  const [newCustomers, setNewCustomers] = useState(initialDraft?.policies.newCustomers ?? "");
  const [refunds, setRefunds] = useState(initialDraft?.policies.refunds ?? "");
  const [faqs, setFaqs] = useState<FaqDraft[]>(
    initialDraft?.faqs.length ? initialDraft.faqs : [emptyFaq()],
  );

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isSaving, startSaveTransition] = useTransition();

  const [notes, setNotes] = useState<KnowledgeEntryRow[]>(initialNotesStatus?.entries ?? []);
  const [noteText, setNoteText] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [isAddingNote, startNoteTransition] = useTransition();
  const [showUpgrade, setShowUpgrade] = useState(false);

  function handleAddNote() {
    if (!noteText.trim() || isAddingNote) return;
    setNoteError(null);
    const text = noteText;
    startNoteTransition(async () => {
      const result = await addKnowledgeNote(text);
      if ("error" in result) {
        setNoteError(result.error);
        return;
      }
      setNoteText("");
      setNotes((prev) => [result.entry, ...prev]);
    });
  }

  function handleDeleteNote(id: string) {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    startNoteTransition(async () => {
      const result = await deleteKnowledgeEntry(id);
      if (result && "error" in result) {
        setNoteError(result.error);
      }
    });
  }

  function handleSave() {
    setSaveError(null);
    setSaved(false);
    startSaveTransition(async () => {
      const result = await saveBusinessKnowledge({
        businessType,
        whatYouDo,
        address,
        suburb,
        howToFind,
        areas,
        services,
        policies: { booking, payment, newCustomers, refunds },
        faqs,
      });
      if (result && "error" in result) {
        setSaveError(result.error);
        return;
      }
      setSaved(true);
    });
  }

  const hints = HINTS_BY_TYPE[businessType] ?? HINTS_BY_TYPE.other;

  const realServices = services.filter((s) => s.name.trim());
  const realFaqs = faqs.filter((f) => f.question.trim());
  const filledPolicies = [
    ["Booking, cancelling and moving", booking],
    ["Payment and deposits", payment],
    ["New customers", newCustomers],
    ["Refunds and guarantees", refunds],
  ].filter(([, v]) => v.trim());

  const percentDone = useMemo(() => {
    const checks = [
      whatYouDo.trim().length > 0,
      address.trim().length > 0 || suburb.trim().length > 0,
      realServices.length > 0,
      filledPolicies.length > 0,
      realFaqs.length > 0,
    ];
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }, [
    whatYouDo,
    address,
    suburb,
    realServices.length,
    filledPolicies.length,
    realFaqs.length,
  ]);

  const priceRange = useMemo(() => {
    if (!realServices.length) return null;
    const nums: number[] = [];
    let anyFree = false;
    for (const s of realServices) {
      const from = parseFloat(s.from);
      const to = parseFloat(s.to);
      if (!isNaN(from)) {
        if (from === 0) anyFree = true;
        else nums.push(from);
      }
      if (!isNaN(to)) nums.push(to);
    }
    if (!nums.length) return anyFree ? "free" : "priced on request";
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const low = anyFree ? "free" : `A$${min}`;
    return min === max ? `A$${min}` : `${low} to A$${max}`;
  }, [realServices]);

  function ask(q: string) {
    if (!q.trim() || isPending) return;
    setError(null);
    setQuestion("");
    const next: ChatMessage[] = [...messages, { role: "user", content: q }];
    setMessages(next);

    startTransition(async () => {
      const result = await askFromDraftKnowledge(
        {
          businessType,
          whatYouDo,
          address,
          suburb,
          howToFind,
          areas,
          services,
          policies: { booking, payment, newCustomers, refunds },
          faqs,
        },
        messages,
        q,
        notes.map((n) => ({ title: n.title, body: n.body })),
      );
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setMessages((m) => [...m, { role: "assistant", content: result.reply }]);
    });
  }

  return (
    <div className="frame">
      <div className="top">
        <div>
          <h1>Business knowledge</h1>
          <p className="sub">
            Tell Ringly about your business in plain words. It uses this, and
            only this, to answer callers.
          </p>
        </div>
        <div className="row" style={{ gap: 12, alignItems: "center" }}>
          {!canEdit && <span className="sub">Only the business owner can save changes</span>}
          {canEdit && saved && !isSaving && <span className="sub">Saved</span>}
          <button
            className="btn"
            type="button"
            disabled={!canEdit || isSaving}
            onClick={handleSave}
          >
            {isSaving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>

      {loadError && (
        <p className="err" role="alert" style={{ marginBottom: 14 }}>
          {loadError}
        </p>
      )}
      {saveError && (
        <p className="err" role="alert" style={{ marginBottom: 14 }}>
          {saveError}
        </p>
      )}

      <div className="g2 wide">
        <div className="stack">
          <section className="card">
            <h2>About your business</h2>
            <label className="field">
              <span>Type of business</span>
              <select
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
              >
                {BUSINESS_TYPES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>What you do</span>
              <p className="sub" style={{ marginTop: -4, marginBottom: 6 }}>
                One or two sentences, the way you&apos;d describe it to a new
                customer.
              </p>
              <textarea
                rows={2}
                value={whatYouDo}
                onChange={(e) => setWhatYouDo(e.target.value)}
                placeholder="A family-run plumbing business covering repairs, installs and emergency call-outs."
              />
            </label>
          </section>

          <section className="card">
            <h2>Location</h2>
            <label className="field">
              <span>Address</span>
              <p className="sub" style={{ marginTop: -4, marginBottom: 6 }}>
                If you have a shopfront or office. Leave this blank if you
                don&apos;t want to share a full address.
              </p>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="12 Mill Lane, Richmond"
              />
            </label>
            <label className="field">
              <span>Suburb or area</span>
              <p className="sub" style={{ marginTop: -4, marginBottom: 6 }}>
                If you&apos;d rather not give a full address, just the general
                area is fine.
              </p>
              <input
                value={suburb}
                onChange={(e) => setSuburb(e.target.value)}
                placeholder="Richmond"
              />
            </label>
            <label className="field">
              <span>How to find you</span>
              <p className="sub" style={{ marginTop: -4, marginBottom: 6 }}>
                Parking, entrances, access and landmarks.
              </p>
              <textarea
                rows={2}
                value={howToFind}
                onChange={(e) => setHowToFind(e.target.value)}
                placeholder="There's parking out front. Ring the bell at the side gate."
              />
            </label>
            <label className="field">
              <span>Areas you travel to</span>
              <p className="sub" style={{ marginTop: -4, marginBottom: 6 }}>
                Only if you go to customers, like a plumber or mobile groomer.
              </p>
              <input
                value={areas}
                onChange={(e) => setAreas(e.target.value)}
                placeholder="Richmond, Hawthorn and Kew"
              />
            </label>
          </section>

          <section className="card">
            <h2>Services and prices</h2>
            <p className="sub">
              Give a range when the price depends on the job. Use 0 for free.
              Leave both prices empty if you quote after seeing the job.
            </p>
            <div className="svcrows">
              <div className="svchead">
                <span>Service</span>
                <span>From (A$)</span>
                <span>To (A$)</span>
                <span />
              </div>
              {services.map((s, i) => (
                <div className="svcrow" key={i}>
                  <input
                    value={s.name}
                    onChange={(e) =>
                      setServices((ss) =>
                        ss.map((row, j) =>
                          j === i ? { ...row, name: e.target.value } : row,
                        ),
                      )
                    }
                    placeholder="Service name"
                    aria-label="Service name"
                  />
                  <input
                    type="number"
                    value={s.from}
                    onChange={(e) =>
                      setServices((ss) =>
                        ss.map((row, j) =>
                          j === i ? { ...row, from: e.target.value } : row,
                        ),
                      )
                    }
                    placeholder="From"
                    aria-label="Price from"
                  />
                  <input
                    type="number"
                    value={s.to}
                    onChange={(e) =>
                      setServices((ss) =>
                        ss.map((row, j) =>
                          j === i ? { ...row, to: e.target.value } : row,
                        ),
                      )
                    }
                    placeholder="To"
                    aria-label="Price to"
                  />
                  <button
                    type="button"
                    className="btn soft icon"
                    aria-label={`Remove ${s.name || "service"}`}
                    onClick={() =>
                      setServices((ss) => ss.filter((_, j) => j !== i))
                    }
                  >
                    ×
                  </button>
                  {s.name.trim() && <p className="said">{priceLine(s)}</p>}
                </div>
              ))}
            </div>
            <button
              className="btn soft"
              type="button"
              style={{ marginTop: 14 }}
              onClick={() => setServices((ss) => [...ss, emptyService()])}
            >
              Add a service
            </button>
          </section>

          <section className="card">
            <h2>Policies</h2>
            <label className="field">
              <span>Booking, cancelling and moving</span>
              <textarea
                rows={2}
                value={booking}
                onChange={(e) => setBooking(e.target.value)}
                placeholder="We ask for at least 24 hours' notice to cancel or move a booking."
              />
            </label>
            <label className="field">
              <span>Payment and deposits</span>
              <textarea
                rows={2}
                value={payment}
                onChange={(e) => setPayment(e.target.value)}
                placeholder="Card or bank transfer on completion. Large jobs need a deposit."
              />
            </label>
            <label className="field">
              <span>New customers</span>
              <textarea
                rows={2}
                value={newCustomers}
                onChange={(e) => setNewCustomers(e.target.value)}
                placeholder="Yes, we're taking on new customers across our service area."
              />
            </label>
            <label className="field">
              <span>Refunds and guarantees</span>
              <textarea
                rows={2}
                value={refunds}
                onChange={(e) => setRefunds(e.target.value)}
                placeholder="We guarantee our workmanship for 12 months."
              />
            </label>
          </section>

          <section className="card">
            <h2>Common questions</h2>
            <div className="svcrows">
              {faqs.map((f, i) => (
                <div className="faqrow" key={i}>
                  <div>
                    <input
                      value={f.question}
                      onChange={(e) =>
                        setFaqs((fs) =>
                          fs.map((row, j) =>
                            j === i
                              ? { ...row, question: e.target.value }
                              : row,
                          ),
                        )
                      }
                      placeholder="A question customers often ask"
                      aria-label="Question"
                    />
                    <textarea
                      rows={2}
                      value={f.answer}
                      onChange={(e) =>
                        setFaqs((fs) =>
                          fs.map((row, j) =>
                            j === i ? { ...row, answer: e.target.value } : row,
                          ),
                        )
                      }
                      placeholder="How you'd answer it"
                      aria-label="Answer"
                    />
                  </div>
                  <button
                    type="button"
                    className="btn soft icon"
                    aria-label="Remove question"
                    onClick={() => setFaqs((fs) => fs.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              className="btn soft"
              type="button"
              style={{ marginTop: 14 }}
              onClick={() => setFaqs((fs) => [...fs, emptyFaq()])}
            >
              Add a question
            </button>
          </section>

        </div>

        <div className="stack">
          <section className="card kbside">
            <div className="split">
              <h2>What Ringly understands</h2>
              <b>{percentDone}%</b>
            </div>
            <div className="meter" style={{ marginBottom: 14 }}>
              <i style={{ width: `${percentDone}%` }} />
            </div>
            <dl className="facts">
              <dt>The business</dt>
              <dd>
                {businessName} is a{" "}
                {(BUSINESS_TYPES.find(([v]) => v === businessType)?.[1] ??
                  "business"
                ).toLowerCase()}
                .{whatYouDo ? ` ${whatYouDo}` : ""}
              </dd>
              <dt>Where</dt>
              <dd>{address || suburb || "Not set yet."}</dd>
              <dt>Services and prices</dt>
              <dd>
                {realServices.length
                  ? `${realServices.length} service${
                      realServices.length === 1 ? "" : "s"
                    }${priceRange ? `, from ${priceRange}` : ""}`
                  : "Nothing added yet."}
              </dd>
              <dt>Policies</dt>
              <dd>
                {filledPolicies.length
                  ? filledPolicies.map(([label]) => label).join(", ")
                  : "Nothing added yet."}
              </dd>
              <dt>Common questions</dt>
              <dd>
                {realFaqs.length
                  ? `${realFaqs.length} answered`
                  : "None added yet."}
              </dd>
              <dt>Custom business knowledge</dt>
              <dd>
                {notes.length ? `${notes.length} note${notes.length === 1 ? "" : "s"}` : "Nothing added yet."}
              </dd>
            </dl>
          </section>

          <section className="card">
            <h2>Custom business knowledge</h2>
            <p className="sub">
              Type any other detail callers might ask about — Ringly will use it the same way it uses everything
              above.
            </p>
            {!initialNotesStatus ? (
              <p className="err" role="alert">
                Couldn&apos;t load this section.
              </p>
            ) : !initialNotesStatus.allowed ? (
              <>
                <p className="sub" style={{ marginBottom: 10 }}>
                  Custom knowledge like this needs the {getPlan(initialNotesStatus.minPlanId).name} plan or higher.
                </p>
                <button type="button" className="btn soft" onClick={() => setShowUpgrade(true)}>
                  See upgrade options
                </button>
                <UpgradePopup
                  open={showUpgrade}
                  featureName="custom business knowledge"
                  reasonText="Give the receptionist extra notes, policies and FAQs beyond what's above."
                  currentPlanId={initialNotesStatus.currentPlanId}
                  minPlanId={initialNotesStatus.minPlanId}
                  benefits={[]}
                  onClose={() => setShowUpgrade(false)}
                />
              </>
            ) : (
              <>
                <form
                  className="add"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddNote();
                  }}
                >
                  <input
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="e.g. We don't do gas jobs, only water and drainage"
                    aria-label="Custom business knowledge"
                    disabled={!canEdit || isAddingNote}
                  />
                  <button className="btn" type="submit" disabled={!canEdit || isAddingNote}>
                    {isAddingNote ? "Adding…" : "Add"}
                  </button>
                </form>
                {noteError && (
                  <p className="err" role="alert" style={{ marginTop: 8 }}>
                    {noteError}
                  </p>
                )}
                {notes.length > 0 && (
                  <ul style={{ listStyle: "none", padding: 0, margin: "14px 0 0" }}>
                    {notes.map((note) => (
                      <li key={note.id} className="conn" style={{ marginBottom: 8 }}>
                        <div>
                          <p className="sub" style={{ margin: 0, color: "var(--ink)" }}>
                            {note.body}
                          </p>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            className="btn soft icon"
                            aria-label={`Remove "${note.title}"`}
                            onClick={() => handleDeleteNote(note.id)}
                          >
                            ×
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>

          <section className="card test">
            <div className="split">
              <h2>Ask Ringly</h2>
              <button
                type="button"
                className="link"
                onClick={() => setMessages([])}
              >
                Start over
              </button>
            </div>
            <p className="sub" style={{ marginBottom: 14 }}>
              Answers from what&apos;s on this page, saved or not.
            </p>
            <div className="chat" aria-live="polite">
              <div className="msg out">
                Hi, this is {businessName}. How can I help?
              </div>
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`msg ${m.role === "assistant" ? "out" : ""}`}
                >
                  {m.content}
                </div>
              ))}
              {isPending && <div className="msg out">Thinking…</div>}
            </div>
            <form
              className="add"
              onSubmit={(e) => {
                e.preventDefault();
                ask(question);
              }}
            >
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask what a caller might ask"
                aria-label="Ask a question"
                disabled={isPending}
              />
              <button className="btn" type="submit" disabled={isPending}>
                Ask
              </button>
            </form>
            <div className="hints" style={{ marginTop: 10, marginBottom: 0 }}>
              {hints.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => ask(h)}
                  disabled={isPending}
                >
                  {h}
                </button>
              ))}
            </div>
            {error && (
              <p className="err" role="alert" style={{ marginTop: 8 }}>
                {error}
              </p>
            )}
          </section>

          <section className="card">
            <h2>Keep it safe</h2>
            <p className="sub">
              Card numbers, passwords, bank details and ID numbers shouldn&apos;t
              be saved here. Individual customer details belong on the{" "}
              Customers page instead.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
