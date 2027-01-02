"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { signUp } from "@/lib/actions/auth";
import { RinglyMark } from "../layout";
import { BUSINESS_TYPES, DAYS, CALL_MODES } from "./plans";
import type { Plan } from "@/lib/plans";

type FormState = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  terms: boolean;
  businessName: string;
  businessType: string;
  phone: string;
  website: string;
  callMode: string;
  openDays: boolean[];
  opensAt: string;
  closesAt: string;
};

const STEP_LABELS = ["Your account", "Your business", "Your calls", "Your plan"];

function greetingFor(form: FormState) {
  const biz = form.businessName.trim() || "Your business";
  return `Thanks for calling ${biz}. This is Ringly, the AI receptionist. How can I help?`;
}

export function SignupClient({ plan }: { plan: Plan }) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    terms: false,
    businessName: "",
    businessType: "plumbing",
    phone: "",
    website: "",
    callMode: "missed",
    openDays: [true, true, true, true, true, false, false],
    opensAt: "08:00",
    closesAt: "17:00",
  });
  const [state, formAction] = useActionState(signUp, undefined);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function toggleDay(i: number) {
    setForm((f) => {
      const next = [...f.openDays];
      next[i] = !next[i];
      return { ...f, openDays: next };
    });
  }

  return (
    <>
      <main className="form-side">
        <Link className="brand" href="/">
          <RinglyMark />
          Ringly
        </Link>
        <div className="wrap">
          <ol className="steps" aria-label="Sign-up progress">
            {STEP_LABELS.map((label, i) => (
              <li
                key={label}
                className={i < step - 1 ? "done" : i === step - 1 ? "current" : ""}
              >
                {label}
              </li>
            ))}
          </ol>

          {step === 1 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.firstName || !form.email || !form.password || !form.terms) return;
                setStep(2);
              }}
            >
              <h1 tabIndex={-1}>Create your account</h1>
              <p className="lead">
                Setup takes about five minutes. You can change everything later.
              </p>
              <div className="two">
                <div>
                  <label htmlFor="first">First name</label>
                  <input
                    id="first"
                    value={form.firstName}
                    onChange={(e) => update("firstName", e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="last">Last name</label>
                  <input
                    id="last"
                    value={form.lastName}
                    onChange={(e) => update("lastName", e.target.value)}
                  />
                </div>
              </div>
              <label htmlFor="email">Work email</label>
              <input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
                required
              />
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                minLength={8}
                value={form.password}
                onChange={(e) => update("password", e.target.value)}
                required
              />
              <p className="fine" style={{ marginTop: 6 }}>
                8 or more characters, including a number.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={form.terms}
                  onChange={(e) => update("terms", e.target.checked)}
                />
                <span>
                  I agree to the <a href="#terms">terms</a> and{" "}
                  <a href="#privacy">privacy policy</a>
                </span>
              </label>
              <button className="btn">Continue</button>
              <p className="switch">
                Already have an account? <Link href="/login">Sign in</Link>
              </p>
            </form>
          )}

          {step === 2 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.businessName) return;
                setStep(3);
              }}
            >
              <h1 tabIndex={-1}>Tell us about your business</h1>
              <p className="lead">
                Ringly answers with this name and learns the basics of your trade.
              </p>
              <label htmlFor="biz">Business name</label>
              <input
                id="biz"
                value={form.businessName}
                onChange={(e) => update("businessName", e.target.value)}
                required
              />
              <label htmlFor="type">What kind of trade is it?</label>
              <select
                id="type"
                value={form.businessType}
                onChange={(e) => update("businessType", e.target.value)}
              >
                {BUSINESS_TYPES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <label htmlFor="phone">Business phone number</label>
              <input
                id="phone"
                type="tel"
                placeholder="The number customers call now"
                value={form.phone}
                onChange={(e) => update("phone", e.target.value)}
              />
              <label htmlFor="site">
                Website <span className="fine">(optional)</span>
              </label>
              <input
                id="site"
                type="text"
                placeholder="yourbusiness.com"
                value={form.website}
                onChange={(e) => update("website", e.target.value)}
              />
              <div className="nav">
                <button type="button" className="btn soft" onClick={() => setStep(1)}>
                  Back
                </button>
                <button className="btn">Continue</button>
              </div>
            </form>
          )}

          {step === 3 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.openDays.some(Boolean) || form.opensAt >= form.closesAt) return;
                setStep(4);
              }}
            >
              <h1 tabIndex={-1}>When should Ringly answer?</h1>
              <p className="lead">
                Start small if you like. Most businesses begin with the calls they miss.
              </p>
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="lab" style={{ marginTop: 0 }}>
                  Calls Ringly answers
                </legend>
                {CALL_MODES.map(([value, title, detail]) => (
                  <label className="choice" key={value}>
                    <input
                      type="radio"
                      name="mode"
                      checked={form.callMode === value}
                      onChange={() => update("callMode", value)}
                    />
                    <span>
                      <b>{title}</b>
                      {detail}
                    </span>
                  </label>
                ))}
              </fieldset>
              <p className="lab">Opening days</p>
              <div
                role="group"
                aria-label="Opening days"
                style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
              >
                {DAYS.map((d, i) => (
                  <button
                    type="button"
                    key={d}
                    aria-pressed={form.openDays[i]}
                    onClick={() => toggleDay(i)}
                    style={{
                      minWidth: 52,
                      minHeight: 44,
                      borderRadius: 12,
                      fontWeight: 600,
                      fontSize: 15,
                      boxShadow: "inset 0 0 0 1px var(--edge)",
                      background: form.openDays[i] ? "var(--violet)" : undefined,
                      color: form.openDays[i] ? "#fff" : undefined,
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <div className="two">
                <div>
                  <label htmlFor="opens">Opens</label>
                  <input
                    id="opens"
                    type="time"
                    value={form.opensAt}
                    onChange={(e) => update("opensAt", e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="closes">Closes</label>
                  <input
                    id="closes"
                    type="time"
                    value={form.closesAt}
                    onChange={(e) => update("closesAt", e.target.value)}
                  />
                </div>
              </div>
              <div className="nav">
                <button type="button" className="btn soft" onClick={() => setStep(2)}>
                  Back
                </button>
                <button className="btn">Continue</button>
              </div>
            </form>
          )}

          {step === 4 && (
            <form action={formAction}>
              <input type="hidden" name="firstName" value={form.firstName} />
              <input type="hidden" name="lastName" value={form.lastName} />
              <input type="hidden" name="email" value={form.email} />
              <input type="hidden" name="password" value={form.password} />
              <input type="hidden" name="businessName" value={form.businessName} />
              <input type="hidden" name="businessType" value={form.businessType} />
              <input type="hidden" name="phone" value={form.phone} />
              <input type="hidden" name="website" value={form.website} />
              <input type="hidden" name="callMode" value={form.callMode} />
              <input type="hidden" name="openDays" value={JSON.stringify(form.openDays)} />
              <input type="hidden" name="opensAt" value={form.opensAt} />
              <input type="hidden" name="closesAt" value={form.closesAt} />
              <input type="hidden" name="planId" value={plan.id} />

              <h1 tabIndex={-1}>Your plan</h1>
              <p className="lead">
                {plan.id === "custom"
                  ? "No card needed. Submit your details and our team will reach out to set up custom pricing."
                  : plan.id === "free"
                    ? "No card needed — your business goes live as soon as you submit this."
                    : "You'll pay by card on the next step, and your business goes live as soon as payment is confirmed."}
              </p>
              <div className="choice" style={{ alignItems: "flex-start" }}>
                <span>
                  <b style={{ textTransform: "capitalize" }}>
                    {plan.name}
                    {plan.best && <span className="tag">Most popular</span>}
                  </b>
                  {plan.blurb}
                </span>
                <span className="price">
                  {plan.monthlyPrice === null ? (
                    <b>Custom</b>
                  ) : (
                    <>
                      <b>A${plan.monthlyPrice}</b>
                      <br />a month
                    </>
                  )}
                </span>
              </div>
              <p className="switch">
                <Link href="/#pricing">Change plan</Link>
              </p>
              {state?.error && (
                <p role="alert" className="err">
                  {state.error}
                </p>
              )}
              <div className="nav">
                <button type="button" className="btn soft" onClick={() => setStep(3)}>
                  Back
                </button>
                <button className="btn">
                  {plan.id === "custom"
                    ? "Submit request"
                    : plan.id === "free"
                      ? "Create my account"
                      : "Continue to payment"}
                </button>
              </div>
            </form>
          )}
        </div>
        <p className="fine">
          {plan.id === "custom"
            ? "Real accounts: this creates a Supabase Auth user and sends your details to our sales team."
            : plan.id === "free"
              ? "Real accounts: this creates a Supabase Auth user and your business right away — no payment involved."
              : `Real accounts: this creates a Supabase Auth user, then a Stripe checkout for the ${plan.name} plan. Your business is created once payment is confirmed.`}
        </p>
      </main>

      <aside className="panel">
        <h2>Your receptionist, taking shape</h2>
        <div className="phone">
          <div className="top">
            <RinglyMark />
            <div>
              <b>{form.businessName || "Your business"}</b>
              <span>
                Ringly answers{" "}
                {CALL_MODES.find((m) => m[0] === form.callMode)?.[1].toLowerCase()}
              </span>
            </div>
          </div>
          <p className="bubble">{greetingFor(form)}</p>
        </div>
        <ul className="todo">
          {STEP_LABELS.map((label, i) => (
            <li key={label} className={i < step - 1 ? "done" : ""}>
              <i>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="m5 12.5 4.5 4.5L19 7.5"
                  />
                </svg>
              </i>
              {label}
            </li>
          ))}
        </ul>
      </aside>
    </>
  );
}
