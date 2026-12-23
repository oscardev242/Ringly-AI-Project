"use client";

import { useState } from "react";
import { submitPublicSmsOptIn } from "@/lib/actions/sms-consent-public";

// The real, functional public opt-in form behind Ringly's toll-free
// verification evidence — a visitor's submission here actually creates a
// customer/enquiry record, and (only if the box is checked) a real
// sms_consents row via the same server-side recording path every other
// consent surface in this app uses. Nothing here is decorative.
export function PublicOptInForm({ businessName }: { businessName: string }) {
  const [business, setBusiness] = useState(businessName);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ consented: boolean } | null>(null);

  const shownName = business.trim() || "this business";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!business.trim()) return setError("Business name is required.");
    if (!name.trim()) return setError("Your name is required.");
    if (!phone.trim()) return setError("A mobile phone number is required.");

    setSubmitting(true);
    try {
      const result = await submitPublicSmsOptIn({
        businessName: business,
        customerName: name,
        phone,
        consent: agreed,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setDone({ consented: agreed });
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="card consent-form" style={{ padding: 20, marginTop: 8 }}>
        <p style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>
          Thanks — your enquiry has been sent to {shownName}.
        </p>
        <p className="sub" style={{ marginTop: 6 }}>
          {done.consented
            ? "You've also opted in to receive SMS messages as described below. Reply STOP at any time to opt out."
            : "You haven't opted in to SMS messages. You can still be contacted by phone or email about this enquiry."}
        </p>
      </div>
    );
  }

  return (
    <form className="card consent-form" style={{ padding: 20, marginTop: 8 }} onSubmit={handleSubmit} noValidate>
      <label className="field">
        <span>Business name</span>
        <input
          type="text"
          value={business}
          onChange={(e) => setBusiness(e.target.value)}
          placeholder="The business you're contacting"
          maxLength={200}
          required
        />
      </label>

      <label className="field">
        <span>Your full name</span>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Jordan Lee"
          maxLength={200}
          required
        />
      </label>

      <label className="field">
        <span>Your mobile phone number</span>
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="(555) 123-4567"
          required
        />
      </label>

      <div className="notice" style={{ marginTop: 14 }}>
        <strong>About the messages you may receive:</strong> responses to your enquiry, missed-call
        follow-ups, appointment confirmations, scheduling updates, job reminders and service
        notifications. Message frequency varies. Message and data rates may apply. Reply STOP to opt
        out at any time. Reply HELP for assistance. Consent is not a condition of purchase.
      </div>

      <label className="row consent-checkbox" style={{ alignItems: "flex-start", gap: 10, marginTop: 14, fontWeight: 400 }}>
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span className="sub" style={{ margin: 0 }}>
          I agree to receive SMS messages from {shownName} regarding service enquiries, missed calls,
          appointment confirmations, scheduling updates, job reminders and service notifications.
          Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP
          for assistance. Consent is not a condition of purchase.
        </span>
      </label>

      <p className="sub" style={{ marginTop: 10 }}>
        This checkbox is optional — you can submit your enquiry without agreeing to receive SMS
        messages. See our{" "}
        <a href="/privacy" target="_blank" rel="noopener noreferrer">
          Privacy Policy
        </a>{" "}
        and{" "}
        <a href="/terms" target="_blank" rel="noopener noreferrer">
          Terms &amp; Conditions
        </a>
        . Mobile information and SMS consent data will not be shared with third parties or affiliates
        for their own marketing or promotional purposes. All the above categories exclude text
        messaging originator opt-in data and consent; this information won&apos;t be shared with any
        third parties.
      </p>

      {error && (
        <p className="sub" style={{ marginTop: 10, color: "#b42318", fontWeight: 600 }} role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn small" style={{ marginTop: 14 }} disabled={submitting}>
        {submitting ? "Sending…" : "Send enquiry"}
      </button>
    </form>
  );
}
