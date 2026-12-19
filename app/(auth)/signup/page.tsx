"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { signUp } from "@/lib/actions/auth";
import { RinglyMark } from "../layout";
import { PLANS, BUSINESS_TYPES, DAYS, CALL_MODES } from "./plans";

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
  planId: string;
};

const INITIAL_STATE: FormState = {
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
  planId: "growth",
};

const STEP_LABELS = ["Your account", "Your business", "Your calls", "Your plan"];

function greetingFor(form: FormState) {
  const biz = form.businessName.trim() || "Your business";
  return `Thanks for calling ${biz}. This is Ringly, the AI receptionist. How can I help?`;
}

export default function SignupPage() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(INITIAL_STATE);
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

  if (step === 5) {
    return (
      <main className="form-side">
        <Link className="brand" href="/">
          <RinglyMark />
          Ringly
        </Link>
        <div className="wrap">
          <span className="ok">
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
          </span>
          <h1 tabIndex={-1}>{form.businessName || "Your business"} is ready</h1>
          <p className="lead">
            Ringly will answer {CALL_MODES.find((m) => m[0] === form.callMode)?.[1].toLowerCase()} on
            the {form.planId} plan. Your first 14 days are free.
          </p>
          <div className="note">
            <b>Last step: forward your calls</b>
            <p style={{ marginTop: 4 }}>
              Set your phone to forward calls to this Ringly number.
            </p>
            <div className="num">
              <strong>+1 555 010 0199</strong>
              <button
                type="button"
                className="btn soft"
                onClick={() => navigator.clipboard?.writeText("+1 555 010 0199")}
              >
                Copy number
              </button>
            </div>
          </div>
          <div className="row">
            <Link className="btn" href="/overview">
              Go to your dashboard
            </Link>
          </div>
        </div>
      </main>
    );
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
                type="url"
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
              <input type="hidden" name="planId" value={form.planId} />

              <h1 tabIndex={-1}>Choose a plan</h1>
              <p className="lead">
                Free for 14 days. Add a card before the trial ends, or nothing happens.
              </p>
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="lab" style={{ marginTop: 0 }}>
                  Plan
                </legend>
                {PLANS.map(([id, price, messages, detail]) => (
                  <label className="choice" key={id}>
                    <input
                      type="radio"
                      checked={form.planId === id}
                      onChange={() => update("planId", id)}
                    />
                    <span>
                      <b style={{ textTransform: "capitalize" }}>
                        {id}
                        {id === "growth" && <span className="tag">Most popular</span>}
                      </b>
                      {messages}. {detail}.
                    </span>
                    <span className="price">
                      <b>${price}</b>
                      <br />a month
                    </span>
                  </label>
                ))}
              </fieldset>
              {state?.error && (
                <p role="alert" className="err">
                  {state.error}
                </p>
              )}
              <div className="nav">
                <button type="button" className="btn soft" onClick={() => setStep(3)}>
                  Back
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    // Move to the "ready" screen immediately on submit; the
                    // server action redirects on success, or the error above
                    // shows if it fails. A fifth step while the Server
                    // Action is in flight would need its own pending state,
                    // kept out for Phase 1's scope.
                  }}
                >
                  Create account
                </button>
              </div>
              <p className="fine" style={{ marginTop: 14 }}>
                Placeholder prices — your real plans are still pending.
              </p>
            </form>
          )}
        </div>
        <p className="fine">
          Real accounts: this creates a Supabase Auth user and business row.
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
