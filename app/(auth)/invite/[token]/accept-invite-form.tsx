"use client";

import { useActionState, useState } from "react";
import { acceptInvite } from "@/lib/actions/team";

export function AcceptInviteForm({ token, email }: { token: string; email: string }) {
  const [showPassword, setShowPassword] = useState(false);
  const boundAction = acceptInvite.bind(null, token);
  const [state, formAction, pending] = useActionState(boundAction, undefined);

  return (
    <form action={formAction}>
      <label htmlFor="displayEmail">Email</label>
      <input id="displayEmail" value={email} disabled />
      <label htmlFor="password">Choose a password</label>
      <div className="pw">
        <input
          id="password"
          name="password"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          required
        />
        <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label="Show password">
          {showPassword ? "Hide" : "Show"}
        </button>
      </div>
      <p className="sub" style={{ marginTop: 4 }}>
        At least 8 characters, including a number.
      </p>
      {state && "error" in state && (
        <p className="err" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn" type="submit" disabled={pending} style={{ marginTop: 14 }}>
        {pending ? "Joining…" : "Join the team"}
      </button>
    </form>
  );
}
