"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { updatePassword } from "@/lib/actions/auth";
import { RinglyMark } from "../layout";

export default function ResetPasswordPage() {
  const [state, action] = useActionState(updatePassword, undefined);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <main className="form-side">
      <Link className="brand" href="/">
        <RinglyMark />
        Ringly
      </Link>

      <div className="wrap">
        <h1>Choose a new password</h1>
        <p className="lead">
          Pick a new password for your account. You&apos;ll be signed in once it&apos;s saved.
        </p>
        <form action={action}>
          <label htmlFor="password">New password</label>
          <div className="pw">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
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
          <p className="fine">8 or more characters, including a number.</p>
          {state?.error && (
            <p role="alert" className="err">
              {state.error}
            </p>
          )}
          <button className="btn">Save new password</button>
        </form>
      </div>
    </main>
  );
}
