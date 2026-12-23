"use client";

import { useState } from "react";

// The actual, functional public opt-in checkbox — the exact wording
// submitted to Twilio as evidence of the consent process, with a real
// checkbox a visitor can check. Starts unchecked, submits nowhere, and is
// independent of the staff-facing consent form below (ConsentFormPreview),
// which captures real consent in the dashboard. This one exists purely so
// a toll-free verification reviewer sees the live wording, not a
// description of it.
export function PublicOptInForm({ businessName }: { businessName: string }) {
  const [agreed, setAgreed] = useState(false);
  const [phone, setPhone] = useState("");
  const name = businessName || "this business";

  return (
    <div className="card" style={{ padding: 20, marginTop: 8 }}>
      <label className="field">
        <span>Phone number</span>
        <input
          type="tel"
          placeholder="(555) 123-4567"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </label>

      <label className="row" style={{ alignItems: "flex-start", gap: 8, marginTop: 14, fontWeight: 400 }}>
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span className="sub" style={{ margin: 0 }}>
          By checking this box, I agree that {name} may send me SMS text messages, including appointment
          confirmations, scheduling updates, job reminders and customer service messages, at the phone number
          provided. Message frequency varies. Message and data rates may apply. Reply STOP to cancel at any time, or
          HELP for help. Consent is not a condition of any purchase. See our{" "}
          <a href="/privacy" target="_blank" rel="noopener noreferrer">
            Privacy Policy
          </a>{" "}
          and{" "}
          <a href="/terms" target="_blank" rel="noopener noreferrer">
            Terms &amp; Conditions
          </a>
          .
        </span>
      </label>
    </div>
  );
}
