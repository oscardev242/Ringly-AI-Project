"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { sendHelpRequest } from "@/lib/actions/help";
import type { ActionState, HelpPageData } from "@/lib/actions/help";
import { WebCallTest } from "../integrations/web-call-test";

type Category = "Getting started" | "Bookings" | "Calls" | "Phone" | "Texts" | "Account";
const CATEGORIES: Category[] = ["Getting started", "Bookings", "Calls", "Phone", "Texts", "Account"];

type Faq = { id: string; category: Category; q: string; a: React.ReactNode };

function setupFaq(status: HelpPageData["status"]): Faq {
  const oneStepLeft = !status.calendarConnected
    ? "Connect a calendar so Ringly can book jobs."
    : !status.phoneConnected
      ? "Get a phone number for Ringly to answer."
      : !status.receptionistLive
        ? "Press Set up to create your AI receptionist."
        : !status.businessDetailsAdded
          ? "Add your business details so Ringly knows what to say."
          : null;

  return {
    id: "setup",
    category: "Getting started",
    q: "How do I set up my AI receptionist?",
    a: (
      <>
        {oneStepLeft ? (
          <p>
            On your account: one step left. {oneStepLeft}
          </p>
        ) : (
          <p>Your account is fully set up.</p>
        )}
        <p>
          It takes three steps, all at the top of Integrations. Ringly builds your receptionist from your
          business details and opening hours, so check those first.
        </p>
        <ol className="num" style={{ paddingLeft: 18 }}>
          <li>Get a phone number for Ringly to answer.</li>
          <li>Press Set up to create your AI receptionist.</li>
          <li>Connect your calendar so it can offer free times.</li>
          <li>Make a test call before you send customers to it.</li>
        </ol>
        <p>
          <Link className="link" href="/integrations">
            Open Integrations
          </Link>
        </p>
      </>
    ),
  };
}

const STATIC_FAQS: Faq[] = [
  {
    id: "view-calls",
    category: "Bookings",
    q: "How do I view my previous calls?",
    a: <p>Open Conversations to see every call, what Ringly did, and the full transcript.</p>,
  },
  {
    id: "cant-answer",
    category: "Calls",
    q: "What happens when my receptionist cannot answer a question?",
    a: (
      <p>
        It tells the caller it will check, takes their details and flags the question for you here. Once you
        answer, it knows for next time.
      </p>
    ),
  },
  {
    id: "connect-existing-number",
    category: "Phone",
    q: "How do I connect my existing business phone number?",
    a: (
      <p>
        Open Integrations and forward your current number to Ringly, or bring it across completely. Either
        way, you keep the number your customers already have.
      </p>
    ),
  },
  {
    id: "change-greeting",
    category: "Account",
    q: "How do I change what Ringly says?",
    a: <p>Open AI Receptionist, edit the greeting, then try it in the test chat.</p>,
  },
  {
    id: "take-over",
    category: "Calls",
    q: "How do I take over a conversation?",
    a: (
      <p>
        Open it in Conversations and take over — Ringly stays quiet there until you hand it back.
      </p>
    ),
  },
  {
    id: "calls-stopped",
    category: "Calls",
    q: "Calls stopped reaching Ringly",
    a: (
      <p>
        Check Integrations — this almost always means call forwarding was switched off, or the phone number
        was reassigned. If forwarding looks right and calls still aren&apos;t arriving, send us the number and
        roughly when it stopped below.
      </p>
    ),
  },
  {
    id: "didnt-book",
    category: "Bookings",
    q: "It didn\u2019t book someone",
    a: (
      <p>
        Usually the calendar isn&apos;t connected yet, or every slot it offered was already taken. Check
        Integrations first — if the calendar shows connected and this still happens, tell us the caller&apos;s
        name below and we&apos;ll look at exactly what happened.
      </p>
    ),
  },
  {
    id: "wrong-price",
    category: "Bookings",
    q: "It said the wrong price",
    a: (
      <p>
        Ringly only knows the prices in Business knowledge. Open it, correct the price there, and it&apos;ll
        use the right one on the next call — it won&apos;t retroactively fix calls already taken.
      </p>
    ),
  },
  {
    id: "booked-too-little",
    category: "Bookings",
    q: "It booked too little time",
    a: (
      <p>
        Job lengths come from the service durations set in Business knowledge. Open it and adjust how long
        each service takes — Ringly will book that length from then on.
      </p>
    ),
  },
  {
    id: "no-text",
    category: "Texts",
    q: "A customer didn\u2019t get a text",
    a: (
      <p>
        Check the Texts status on this page first — a new toll-free number can take a few days to be verified
        for sending before texts go through reliably. If texts show as ready and one still didn&apos;t arrive,
        tell us the number and when below.
      </p>
    ),
  },
  {
    id: "going-away",
    category: "Account",
    q: "I\u2019m going away",
    a: (
      <p>
        Ringly keeps answering while you&apos;re away — nothing to switch off. If you want a different message
        or different escalation contact while you&apos;re out, update it in AI Receptionist before you go.
      </p>
    ),
  },
];

const ISSUE_SHORTCUTS: { label: string; faqId: string }[] = [
  { label: "Calls stopped reaching Ringly", faqId: "calls-stopped" },
  { label: "It didn't book someone", faqId: "didnt-book" },
  { label: "It said the wrong price", faqId: "wrong-price" },
  { label: "It booked too little time", faqId: "booked-too-little" },
  { label: "A customer didn't get a text", faqId: "no-text" },
  { label: "I'm going away", faqId: "going-away" },
];

function timeAgo(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function HelpClient({ data }: { data: HelpPageData }) {
  const router = useRouter();
  const { status, recentCalls } = data;
  const faqs = [setupFaq(status), ...STATIC_FAQS];

  const [activeCategory, setActiveCategory] = useState<Category>("Getting started");
  const [openFaqId, setOpenFaqId] = useState<string>("setup");
  const [checking, setChecking] = useState(false);
  const faqSectionRef = useRef<HTMLElement>(null);
  const formSectionRef = useRef<HTMLElement>(null);

  const [relatedCallId, setRelatedCallId] = useState<string | null>(null);
  const [relatedCallLabel, setRelatedCallLabel] = useState<string | null>(null);
  const [prefillCategory, setPrefillCategory] = useState<"problem" | "question" | "billing" | "idea">("question");
  const [state, setState] = useState<ActionState>(undefined);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  function submitHelpRequest(formData: FormData) {
    startTransition(async () => {
      const result = await sendHelpRequest(undefined, formData);
      setState(result);
      if (result && "success" in result) {
        formRef.current?.reset();
        setRelatedCallId(null);
        setRelatedCallLabel(null);
      }
    });
  }

  function openIssue(faqId: string) {
    const faq = faqs.find((f) => f.id === faqId);
    if (!faq) return;
    setActiveCategory(faq.category);
    setOpenFaqId(faqId);
    requestAnimationFrame(() => {
      faqSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function reportCall(callId: string, label: string) {
    setRelatedCallId(callId);
    setRelatedCallLabel(label);
    setPrefillCategory("problem");
    requestAnimationFrame(() => {
      formSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function checkAgain() {
    setChecking(true);
    router.refresh();
    setTimeout(() => setChecking(false), 600);
  }

  const statusItems: { ok: boolean; label: string; detail: string; fixHref?: string }[] = [
    {
      ok: status.calendarConnected,
      label: "Calendar",
      detail: status.calendarConnected ? "Connected" : "Not connected, so no bookings",
      fixHref: "/calendar",
    },
    {
      ok: status.phoneConnected,
      label: "Phone number",
      detail: status.phoneConnected ? `Calls are reaching Ringly (${status.phoneNumber})` : "Not connected",
      fixHref: "/integrations",
    },
    {
      ok: status.receptionistLive,
      label: "AI receptionist",
      detail: status.receptionistLive ? "Live and answering" : "Not set up yet",
      fixHref: "/integrations",
    },
    {
      ok: status.textsReady,
      label: "Texts",
      detail: status.textsDetail,
      fixHref: "/integrations",
    },
    {
      ok: status.businessDetailsAdded,
      label: "Business details",
      detail: status.businessDetailsAdded ? "Hours, services and prices added" : "Not added yet",
      fixHref: "/knowledge",
    },
  ];
  const brokenCount = statusItems.filter((i) => !i.ok).length;

  const visibleFaqs = faqs.filter((f) => f.category === activeCategory);

  return (
    <div className="frame">
      <div className="top">
        <h1>Help and support</h1>
      </div>

      <section className="card issue-card" style={{ marginBottom: 18 }}>
        <div className="issue-left">
          <h2>What&apos;s going wrong?</h2>
          <div className="issue-grid">
            {ISSUE_SHORTCUTS.map((s) => (
              <button key={s.faqId} type="button" className="issue-btn" onClick={() => openIssue(s.faqId)}>
                {s.label}
                <span aria-hidden="true">&rsaquo;</span>
              </button>
            ))}
          </div>
        </div>
        <div className="issue-right">
          <h2>Hear it for yourself</h2>
          <p className="sub" style={{ marginTop: 4 }}>
            Talk to your receptionist in this browser. Customers won&apos;t notice.
          </p>
          {status.receptionistLive ? (
            <>
              <p style={{ marginTop: 14, marginBottom: 0 }}>
                <b>Try to trip it up:</b>
              </p>
              <ul className="trip">
                <li>&ldquo;Can you beat another quote?&rdquo;</li>
                <li>&ldquo;I need someone tonight.&rdquo;</li>
              </ul>
              <div className="rows">
                <WebCallTest />
              </div>
            </>
          ) : (
            <p className="empty" style={{ marginTop: 14 }}>
              Set up the AI receptionist in Integrations first, then come back here to test it.
            </p>
          )}
        </div>
      </section>

      <section className="card" style={{ marginBottom: 18 }}>
        <div className="split">
          <h2>{brokenCount === 0 ? "Your account looks good" : "One thing needs fixing on your account"}</h2>
          <button type="button" className="btn soft" onClick={checkAgain} disabled={checking}>
            {checking ? "Checking…" : "Check again"}
          </button>
        </div>
        <p className="sub">Checked just now</p>
        <div className="status-grid">
          {statusItems.map((item) => (
            <div className={`status-item ${item.ok ? "ok" : "bad"}`} key={item.label}>
              <span className="status-ico" aria-hidden="true">
                {item.ok ? "✓" : "!"}
              </span>
              <div>
                <b>{item.label}</b>
                <br />
                <span className="sub">{item.detail}</span>
                {!item.ok && (
                  <div>
                    <Link className="btn soft" href={item.fixHref ?? "/integrations"}>
                      Connect
                    </Link>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="g2 wide" style={{ marginBottom: 18 }}>
        <section className="card" ref={faqSectionRef}>
          <h2>Common questions</h2>
          <div className="tabs" role="tablist" aria-label="Question category" style={{ marginBottom: 10 }}>
            {CATEGORIES.map((c) => (
              <button key={c} type="button" aria-pressed={c === activeCategory} onClick={() => setActiveCategory(c)}>
                {c}
              </button>
            ))}
          </div>
          <div>
            {visibleFaqs.map((f) => (
              <details key={f.id} open={f.id === openFaqId} onToggle={() => setOpenFaqId(f.id)}>
                <summary>{f.q}</summary>
                {f.a}
                <DidThisHelp />
              </details>
            ))}
          </div>
        </section>

        <div className="stack">
        <section className="card" ref={formSectionRef}>
          <h2>Ask our team</h2>
          <p className="sub">We&apos;ll reply by email, usually within a business day.</p>
          <form ref={formRef} action={submitHelpRequest}>
            {relatedCallId && <input type="hidden" name="relatedCallId" value={relatedCallId} />}
            {relatedCallLabel && (
              <p className="sub" style={{ marginTop: 10 }}>
                About the call with <b>{relatedCallLabel}</b>.{" "}
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setRelatedCallId(null);
                    setRelatedCallLabel(null);
                  }}
                >
                  Remove
                </button>
              </p>
            )}
            <input type="hidden" name="category" value={prefillCategory} />
            <label className="field">
              <span>What&apos;s this about?</span>
              <div className="row" style={{ marginTop: 6 }}>
                {(
                  [
                    ["problem", "A problem"],
                    ["question", "Question"],
                    ["billing", "Billing"],
                    ["idea", "Idea"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`btn soft${prefillCategory === value ? " active" : ""}`}
                    aria-pressed={prefillCategory === value}
                    onClick={() => setPrefillCategory(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </label>
            <label className="field">
              <span>What&apos;s going on?</span>
              <textarea rows={5} name="message" placeholder="What happened, and roughly when?" required />
            </label>
            <label className="field" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14 }}>
              <input type="checkbox" name="includeStatus" />
              <span style={{ margin: 0 }}>Include my setup status, so you don&apos;t have to ask</span>
            </label>
            {state && "error" in state && (
              <p className="err" role="alert">
                {state.error}
              </p>
            )}
            {state && "success" in state && <p className="chip ok" style={{ marginTop: 10 }}>Sent</p>}
            <button className="btn" type="submit" style={{ marginTop: 14 }} disabled={pending}>
              {pending ? "Sending…" : "Send message"}
            </button>
          </form>
        </section>

          <section className="card">
            <h2>Need calls back on your own phone?</h2>
            <p className="sub">
              Turn off call forwarding and customers ring you directly again. On many phones you dial{" "}
              <b>#21#</b>. If that doesn&apos;t work, check with your phone company.
            </p>
          </section>
        </div>
      </div>

      <section className="card">
        <h2>Did a call go wrong?</h2>
        <p className="sub">Pick the call and we&apos;ll look at exactly what happened.</p>
        <div className="rows">
          {recentCalls.length === 0 && <p className="empty">No calls yet.</p>}
          {recentCalls.map((c) => (
            <div className="split" key={c.id}>
              <div>
                <b>{c.callerLabel}</b>
                <br />
                <span className="sub">
                  {timeAgo(c.createdAt)}, {c.outcomeLabel}
                </span>
              </div>
              <button type="button" className="btn soft" onClick={() => reportCall(c.id, c.callerLabel)}>
                Report this call
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function DidThisHelp() {
  const [answered, setAnswered] = useState<"yes" | "no" | null>(null);
  return (
    <div className="row" style={{ marginTop: 10 }}>
      <span className="sub">Did this help?</span>
      {answered ? (
        <span className="sub">{answered === "yes" ? "Glad it helped." : "Thanks — try Ask our team below."}</span>
      ) : (
        <>
          <button type="button" className="btn soft" onClick={() => setAnswered("yes")}>
            Yes
          </button>
          <button type="button" className="btn soft" onClick={() => setAnswered("no")}>
            No
          </button>
        </>
      )}
    </div>
  );
}
