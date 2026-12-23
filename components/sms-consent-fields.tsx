"use client";

// Shared by every staff-facing form that captures a phone number (the
// "Add customer"/"Edit customer" dialog and the "Add appointment" dialog)
// so the wording, defaults and links can never drift between them. Both
// checkboxes default to (and must stay) unchecked, are independent of each
// other, and are never required — see the "not a condition of purchase"
// text below, which is load-bearing, not decorative.
export function SmsConsentFields({
  businessName,
  transactional,
  marketing,
  onChangeTransactional,
  onChangeMarketing,
  alreadyGranted,
}: {
  businessName: string;
  transactional: boolean;
  marketing: boolean;
  onChangeTransactional: (checked: boolean) => void;
  onChangeMarketing: (checked: boolean) => void;
  // When a customer already has an active grant, show it as a fact rather
  // than an editable checkbox — unchecking it here must never revoke real
  // consent (only a STOP reply can do that; see lib/sms-consent.ts).
  alreadyGranted?: { transactional: boolean; marketing: boolean };
}) {
  const name = businessName || "this business";
  return (
    <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
      <legend style={{ padding: 0, fontWeight: 600, marginBottom: 6 }}>SMS consent</legend>

      <label className="row" style={{ alignItems: "flex-start", gap: 8, fontWeight: 400 }}>
        {alreadyGranted?.transactional ? (
          <input type="checkbox" checked disabled />
        ) : (
          <input
            type="checkbox"
            checked={transactional}
            onChange={(e) => onChangeTransactional(e.target.checked)}
          />
        )}
        <span className="sub" style={{ margin: 0 }}>
          {alreadyGranted?.transactional
            ? `Has agreed to receive appointment, scheduling, reminder and customer service texts from ${name}.`
            : `Customer agrees to receive appointment confirmations, scheduling updates, job reminders and customer service texts from ${name}.`}
        </span>
      </label>

      <label className="row" style={{ alignItems: "flex-start", gap: 8, marginTop: 8, fontWeight: 400 }}>
        {alreadyGranted?.marketing ? (
          <input type="checkbox" checked disabled />
        ) : (
          <input type="checkbox" checked={marketing} onChange={(e) => onChangeMarketing(e.target.checked)} />
        )}
        <span className="sub" style={{ margin: 0 }}>
          {alreadyGranted?.marketing
            ? `Has also agreed to receive promotional and marketing texts from ${name}.`
            : `Customer also agrees to receive promotional and marketing texts from ${name} (separate from the above).`}
        </span>
      </label>

      <p className="fine" style={{ marginTop: 8 }}>
        Message frequency varies. Message and data rates may apply. Reply STOP to cancel, HELP for help.
        Consent is not a condition of any purchase. See our{" "}
        <a href="/privacy" target="_blank" rel="noopener noreferrer">
          Privacy Policy
        </a>{" "}
        and{" "}
        <a href="/terms" target="_blank" rel="noopener noreferrer">
          Terms &amp; Conditions
        </a>
        .
      </p>
    </fieldset>
  );
}
