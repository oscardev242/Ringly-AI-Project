"use client";

import { useActionState } from "react";
import { updateBusinessProfile } from "@/lib/actions/business";
import { SubmitButton } from "@/components/submit-button";

// Australian timezones only — Ringly's current market. Listed east to west
// so the common east-coast zones (where most Australian businesses are)
// come first.
const AU_TIMEZONES: { value: string; label: string }[] = [
  { value: "Australia/Sydney", label: "Sydney, Melbourne, Canberra (AEST/AEDT)" },
  { value: "Australia/Melbourne", label: "Melbourne (AEST/AEDT)" },
  { value: "Australia/Brisbane", label: "Brisbane (AEST, no daylight saving)" },
  { value: "Australia/Adelaide", label: "Adelaide (ACST/ACDT)" },
  { value: "Australia/Darwin", label: "Darwin (ACST, no daylight saving)" },
  { value: "Australia/Perth", label: "Perth (AWST, no daylight saving)" },
  { value: "Australia/Hobart", label: "Hobart (AEST/AEDT)" },
];

export function BusinessSettingsForm({
  name,
  phone,
  website,
  opensAt,
  closesAt,
  timezone,
}: {
  name: string;
  phone: string;
  website: string;
  opensAt: string;
  closesAt: string;
  timezone: string;
}) {
  const [state, formAction] = useActionState(updateBusinessProfile, undefined);

  return (
    <form action={formAction}>
      <label className="field">
        <span>Business name</span>
        <input name="name" defaultValue={name} required />
      </label>
      <label className="field">
        <span>Phone</span>
        <input name="phone" type="tel" defaultValue={phone} />
      </label>
      <label className="field">
        <span>Website</span>
        <input name="website" type="text" defaultValue={website} />
      </label>
      <label className="field">
        <span>Timezone</span>
        <select name="timezone" defaultValue={timezone}>
          {AU_TIMEZONES.map((tz) => (
            <option key={tz.value} value={tz.value}>
              {tz.label}
            </option>
          ))}
        </select>
      </label>
      <div className="g2" style={{ marginTop: 18, gridTemplateColumns: "1fr 1fr" }}>
        <label>
          <span className="lab">Opens</span>
          <input name="opens_at" type="time" defaultValue={opensAt} />
        </label>
        <label>
          <span className="lab">Closes</span>
          <input name="closes_at" type="time" defaultValue={closesAt} />
        </label>
      </div>
      <div style={{ marginTop: 18 }}>
        <SubmitButton>Save changes</SubmitButton>
      </div>
      {state && "error" in state && (
        <p className="err" role="alert">
          {state.error}
        </p>
      )}
      {state && "success" in state && <p className="sub">Saved.</p>}
    </form>
  );
}
