"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  signIn,
  signInWithGoogle,
  requestPasswordReset,
} from "@/lib/actions/auth";
import { RinglyMark } from "../layout";

type View = "signin" | "reset" | "sent";

function GoogleButton() {
  return (
    <form action={signInWithGoogle}>
      <button type="submit" className="btn soft oauth">
        <span className="g" aria-hidden="true">
          G
        </span>
        <span>Continue with Google</span>
      </button>
    </form>
  );
}

export default function LoginPage() {
  const [view, setView] = useState<View>("signin");
  const [sentTo, setSentTo] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [signInState, signInAction] = useActionState(signIn, undefined);
  const [, resetAction] = useActionState(requestPasswordReset, undefined);

  return (
    <>
      <main className="form-side">
        <Link className="brand" href="/">
          <RinglyMark />
          Ringly
        </Link>

        {view === "signin" && (
          <div className="wrap">
            <h1>Welcome back</h1>
            <p className="lead">
              Sign in to see what Ringly handled while you were busy.
            </p>
            <GoogleButton />
            <p className="or">or use your email</p>
            <form action={signInAction}>
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" required />
              <div className="labrow">
                <label htmlFor="password">Password</label>
                <a
                  href="#reset"
                  onClick={(e) => {
                    e.preventDefault();
                    setView("reset");
                  }}
                >
                  Forgot password?
                </a>
              </div>
              <div className="pw">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Show password"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              {signInState?.error && (
                <p role="alert" className="err">
                  {signInState.error}
                </p>
              )}
              <label className="check">
                <input type="checkbox" name="remember" defaultChecked />
                Keep me signed in on this device
              </label>
              <button className="btn">Sign in</button>
            </form>
            <p className="switch">
              New to Ringly? <Link href="/signup">Create an account</Link>
            </p>
          </div>
        )}

        {view === "reset" && (
          <div className="wrap">
            <h1 tabIndex={-1}>Reset your password</h1>
            <p className="lead">
              Enter the email you sign in with and we&apos;ll send you a link
              to choose a new password.
            </p>
            <form
              action={(formData) => {
                setSentTo(String(formData.get("email") || ""));
                resetAction(formData);
                setView("sent");
              }}
            >
              <label htmlFor="resetEmail">Email</label>
              <input id="resetEmail" name="email" type="email" autoComplete="email" required />
              <button className="btn">Send reset link</button>
            </form>
            <p className="switch">
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  setView("signin");
                }}
              >
                Back to sign in
              </a>
            </p>
          </div>
        )}

        {view === "sent" && (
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
            <h1 tabIndex={-1}>Check your email</h1>
            <p className="lead">
              If an account uses <b>{sentTo}</b>, a reset link is on its way.
              It works for 30 minutes.
            </p>
            <a
              className="btn soft"
              href="#"
              onClick={(e) => {
                e.preventDefault();
                setView("signin");
              }}
            >
              Back to sign in
            </a>
          </div>
        )}

        <p className="fine">
          Real accounts: this sign-in runs through Supabase Auth.
        </p>
      </main>

      <aside className="panel" aria-hidden="true">
        <h2>While you were away, Ringly picked up</h2>
        <div className="cards">
          <div className="card">
            <i>
              <svg viewBox="0 0 24 24">
                <path d="M8 2a1 1 0 0 1 1 1v1h6V3a1 1 0 1 1 2 0v1h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V3a1 1 0 0 1 1-1zM5 10v9h14v-9zm3 5h3v3H8z" />
              </svg>
            </i>
            <div>
              <b>Ken Ito booked a job</b>
              <span>New customer, Monday 11:00 am</span>
            </div>
          </div>
          <div className="card">
            <i>
              <svg viewBox="0 0 24 24">
                <path d="M4 3h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8l-4 3.5V13a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
              </svg>
            </i>
            <div>
              <b>Missed call answered by text</b>
              <span>+1 555 014 2290 replied at 9:42 pm</span>
            </div>
          </div>
          <div className="card">
            <i className="red">
              <svg viewBox="0 0 24 24">
                <path
                  fillRule="evenodd"
                  d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 5h2.4l-.3 6.5h-1.8zM12 15a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6z"
                />
              </svg>
            </i>
            <div>
              <b>Tom needs you</b>
              <span>Billing question, flagged urgent</span>
            </div>
          </div>
        </div>
        <div className="bars">
          {[0.3, 0.5, 0.8, 0.4, 0.6, 0.9, 0.5, 0.7, 0.3, 0.6, 0.4, 0.8].map(
            (h, i) => (
              <i key={i} style={{ height: `${h * 100}%` }} />
            ),
          )}
        </div>
        <p className="cap">Sample activity</p>
      </aside>
    </>
  );
}
