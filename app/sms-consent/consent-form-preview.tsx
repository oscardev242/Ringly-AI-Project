"use client";

import { useState } from "react";
import { SmsConsentFields } from "@/components/sms-consent-fields";

// The real, live SmsConsentFields component — the exact same wording,
// defaults and links shown to a business's own staff in the dashboard when
// they take a customer's phone number over the phone or in person. This
// page exists so Twilio's toll-free verification review (and anyone else)
// can see the genuine consent form, not a description of it. Nothing here
// submits anywhere; both checkboxes are local, start unchecked, and are
// independent of each other, matching production exactly.
export function ConsentFormPreview({ businessName }: { businessName: string }) {
  const [transactional, setTransactional] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [phone, setPhone] = useState("");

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
      <div style={{ marginTop: 14 }}>
        <SmsConsentFields
          businessName={businessName}
          transactional={transactional}
          marketing={marketing}
          onChangeTransactional={setTransactional}
          onChangeMarketing={setMarketing}
        />
      </div>
    </div>
  );
}
