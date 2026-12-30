"use client";

import { useState } from "react";
import Link from "next/link";
import { submitContactSalesLead, type ContactSalesResult } from "@/lib/actions/contact-sales";
import { CALLS_PER_WEEK_OPTIONS, type CallsPerWeek } from "@/lib/contact-sales-options";
import type { Plan } from "@/lib/plans";

const SALES_PHONE = "+61 474 369 009";

function Logo() {
  return (
    <svg viewBox="0 0 74 70" width="34" height="32" aria-hidden="true">
      <rect x="0" y="26" width="11" height="19" rx="5.5" fill="#4f16c4" />
      <rect x="14" y="15" width="12" height="40" rx="6" fill="#8b5cf6" />
      <rect x="30" y="0" width="14" height="70" rx="7" fill="#4f16c4" />
      <rect x="48" y="15" width="12" height="40" rx="6" fill="#8b5cf6" />
      <rect x="63" y="26" width="11" height="19" rx="5.5" fill="#4f16c4" />
    </svg>
  );
}

function formatDay(iso: string): string {
  if (!iso) return iso;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

function formatTime(t: string): string {
  if (!t) return t;
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return t;
  const period = h >= 12 ? "pm" : "am";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

const CALLS_PER_WEEK_LABEL: Record<CallsPerWeek, string> = Object.fromEntries(
  CALLS_PER_WEEK_OPTIONS,
) as Record<CallsPerWeek, string>;

function PlansPanel({ plans }: { plans: Plan[] }) {
  return (
    <aside>
      <div className="cs-panel">
        <h2>Plans</h2>
        <div className="cs-plans">
          {plans.map((p) => (
            <div className="row" key={p.id}>
              <span>{p.name}</span>
              <span>{p.monthlyPrice === 0 ? "$0" : `$${p.monthlyPrice} a month`}</span>
            </div>
          ))}
        </div>
        <div className="cs-custom">
          <div className="top">
            <h3>Custom</h3>
            <span className="tag">Your choice</span>
          </div>
          <p>Priced around your business. We work out what you need together on the call.</p>
        </div>
      </div>
      <div className="cs-next">
        <h3>What happens next</h3>
        <ol>
          <li>We call you at the exact time you picked.</li>
          <li>You hear Ringly answer as your business.</li>
          <li>If you like it, we help you forward your number.</li>
        </ol>
      </div>
      <div className="cs-call">
        Rather call us?{" "}
        <a href={`tel:${SALES_PHONE.replace(/\s+/g, "")}`}>{SALES_PHONE}</a>
      </div>
    </aside>
  );
}

type FormState = {
  fullName: string;
  businessName: string;
  phone: string;
  email: string;
  preferredDay: string;
  preferredTime: string;
  notes: string;
};

const EMPTY_FORM: FormState = {
  fullName: "",
  businessName: "",
  phone: "",
  email: "",
  preferredDay: "",
  preferredTime: "",
  notes: "",
};

export function ContactSalesClient({ plans }: { plans: Plan[] }) {
  const [result, setResult] = useState<ContactSalesResult | null>(null);
  const [callsPerWeek, setCallsPerWeek] = useState<CallsPerWeek | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await submitContactSalesLead({
      ...form,
      callsPerWeek: callsPerWeek ?? "",
    });
    setPending(false);
    if ("success" in res) {
      setResult(res);
    } else {
      setError(res.error);
    }
  }

  if (result && "success" in result) {
    return (
      <div className="cs-wrap">
        <main className="cs-done">
          <div className="ok">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h1>Thanks, {result.fullName.split(" ")[0]}.<br />We&rsquo;ll be in touch.</h1>
          <p className="lead">
            We&rsquo;ll call you on {formatDay(result.preferredDay)} at {formatTime(result.preferredTime)} about
            the Custom plan. Here&rsquo;s what you sent us.
          </p>
          <div className="cs-summary">
            <div className="row"><span>Plan</span><span>Custom</span></div>
            <div className="row"><span>Business</span><span>{result.businessName}</span></div>
            <div className="row"><span>Phone</span><span>{result.phone}</span></div>
            <div className="row"><span>Email</span><span>{result.email}</span></div>
            <div className="row"><span>We call you</span><span>{formatDay(result.preferredDay)} at {formatTime(result.preferredTime)}</span></div>
            <div className="row"><span>Calls a week</span><span>{CALLS_PER_WEEK_LABEL[result.callsPerWeek]}</span></div>
          </div>
          <button
            className="btn ghost"
            onClick={() => {
              setForm({
                fullName: result.fullName,
                businessName: result.businessName,
                phone: result.phone,
                email: result.email,
                preferredDay: result.preferredDay,
                preferredTime: result.preferredTime,
                notes: form.notes,
              });
              setCallsPerWeek(result.callsPerWeek);
              setResult(null);
              setError(null);
            }}
          >
            Change my details
          </button>
        </main>
        <PlansPanel plans={plans} />
      </div>
    );
  }

  return (
    <div className="cs-wrap">
      <main className="cs-form">
        <h1>Talk to us about Custom</h1>
        <p className="lead">
          Tell us a bit about your business. We&rsquo;ll call you, answer your questions and get
          Ringly ready for your phone.
        </p>
        <form onSubmit={handleSubmit}>
          <div className="two">
            <div className="field">
              <label htmlFor="fullName">Your name</label>
              <input
                id="fullName"
                type="text"
                required
                value={form.fullName}
                onChange={(e) => update("fullName", e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="businessName">Business name</label>
              <input
                id="businessName"
                type="text"
                required
                value={form.businessName}
                onChange={(e) => update("businessName", e.target.value)}
              />
            </div>
          </div>
          <div className="two">
            <div className="field">
              <label htmlFor="phone">Phone number</label>
              <input
                id="phone"
                type="tel"
                required
                value={form.phone}
                onChange={(e) => update("phone", e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                required
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <p className="lab">Roughly how many calls do you get a week?</p>
            <div className="cs-pills" role="group" aria-label="Roughly how many calls do you get a week?">
              {CALLS_PER_WEEK_OPTIONS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={callsPerWeek === value}
                  onClick={() => setCallsPerWeek(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <p className="lab">When should we call you?</p>
            <p className="hint">Pick the exact day and time, in your local time.</p>
            <div className="two">
              <div>
                <label htmlFor="preferredDay">Day</label>
                <input
                  id="preferredDay"
                  type="date"
                  required
                  value={form.preferredDay}
                  onChange={(e) => update("preferredDay", e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="preferredTime">Time</label>
                <input
                  id="preferredTime"
                  type="time"
                  required
                  value={form.preferredTime}
                  onChange={(e) => update("preferredTime", e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="notes">
              Anything we should know? <span className="hint" style={{ margin: 0 }}>(optional)</span>
            </label>
            <textarea
              id="notes"
              placeholder="The calls you miss most, or the calendar you use"
              value={form.notes}
              onChange={(e) => update("notes", e.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="cs-err">
              {error}
            </p>
          )}

          <div className="cs-submit">
            <button className="btn" disabled={pending}>
              {pending ? "Sending…" : "Ask for a call"}
            </button>
            <p className="fine">No payment now.</p>
          </div>
        </form>
      </main>
      <PlansPanel plans={plans} />
    </div>
  );
}

export function TopBar() {
  return (
    <header className="nav cs-top">
      <div className="wrap">
        <Link className="brand" href="/">
          <Logo />
          Ringly
        </Link>
        <Link href="/#pricing">Back to pricing</Link>
      </div>
    </header>
  );
}
