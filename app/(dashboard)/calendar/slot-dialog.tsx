"use client";

import { useEffect, useRef, useState } from "react";
import { bookAppointment, createBusyPeriod } from "@/lib/actions/calendar";
import { GRID_START_HOUR, GRID_END_HOUR } from "./calendar-client";
import { SmsConsentFields } from "@/components/sms-consent-fields";

function toDateInputValue(d: Date) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function toTimeInputValue(hour: number) {
  return `${String(Math.floor(hour)).padStart(2, "0")}:${hour % 1 ? "30" : "00"}`;
}

function addMinutesToTimeInputValue(time: string, minutes: number) {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function formatHour(hour: number) {
  const hour12 = ((Math.floor(hour) + 11) % 12) + 1;
  const minutes = hour % 1 ? "30" : "00";
  return `${hour12}:${minutes} ${hour < 12 ? "am" : "pm"}`;
}

function formatDayTitle(d: Date) {
  return d.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });
}

function parseDateInputValue(value: string): Date | null {
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

// Which tabs this popup offers: a specific grid slot click gets "both" (the
// user hasn't said what they want yet), while the header's own "Add
// appointment" / "Block time" buttons already answered that question —
// those open straight into one tab, with no tab switcher at all.
export type SlotDialogMode = "appointment" | "block" | "both";

export function SlotDialog({
  open,
  mode,
  defaultDate,
  defaultHour,
  businessName,
  timezone,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: SlotDialogMode;
  defaultDate: Date;
  defaultHour: number;
  businessName: string;
  timezone: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"appointment" | "block">(mode === "block" ? "block" : "appointment");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [phone, setPhone] = useState("");
  const [smsTransactional, setSmsTransactional] = useState(false);
  const [smsMarketing, setSmsMarketing] = useState(false);
  const [dayLabel, setDayLabel] = useState(() => formatDayTitle(defaultDate));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setTab(mode === "block" ? "block" : "appointment");
      setError(null);
      setPhone("");
      setSmsTransactional(false);
      setSmsMarketing(false);
      // date/start/end are uncontrolled (defaultValue only applies on first
      // mount), so re-seed them here each time the dialog opens with a new
      // slot — otherwise they'd keep showing whichever slot was clicked
      // first, not the one that triggered this open.
      const dateInput = dialog.querySelector<HTMLInputElement>('input[name="date"]');
      const startInput = dialog.querySelector<HTMLInputElement>('input[name="start"]');
      const endInput = dialog.querySelector<HTMLInputElement>('input[name="end"]');
      if (dateInput) dateInput.value = toDateInputValue(defaultDate);
      if (startInput) startInput.value = toTimeInputValue(defaultHour);
      if (endInput) endInput.value = addMinutesToTimeInputValue(toTimeInputValue(defaultHour), 30);
      setDayLabel(formatDayTitle(defaultDate));
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, defaultDate, defaultHour, mode]);

  function handleDateChange(e: React.ChangeEvent<HTMLInputElement>) {
    const parsed = parseDateInputValue(e.target.value);
    if (parsed) setDayLabel(formatDayTitle(parsed));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const form = new FormData(e.currentTarget);
    const dateStr = String(form.get("date") || "");
    const startTimeStr = String(form.get("start") || "");
    const endTimeStr = String(form.get("end") || "");

    if (!dateStr) {
      setError("Choose a day.");
      return;
    }
    const start = new Date(`${dateStr}T${startTimeStr}:00`);
    if (tab === "appointment") {
      const dow = start.getDay();
      if (dow === 0 || dow === 6) {
        setError("Choose a weekday.");
        return;
      }
    }
    const startHour = start.getHours() + start.getMinutes() / 60;
    const latestStart = GRID_END_HOUR - 0.5;
    if (!(startHour >= GRID_START_HOUR && startHour <= latestStart)) {
      setError(
        `Choose a time between ${formatHour(GRID_START_HOUR)} and ${formatHour(latestStart)}.`,
      );
      return;
    }

    const end = new Date(`${dateStr}T${endTimeStr}:00`);
    const endHour = end.getHours() + end.getMinutes() / 60;
    if (!(endHour > startHour && endHour <= GRID_END_HOUR)) {
      setError(`Choose an end time after ${formatHour(startHour)} and by ${formatHour(GRID_END_HOUR)}.`);
      return;
    }

    if (tab === "appointment") {
      const name = String(form.get("name") || "").trim();
      if (!name) {
        setError("Enter who the appointment is for.");
        return;
      }
      const reason = String(form.get("reason") || "").trim();
      const customerPhone = String(form.get("phone") || "").trim();
      const customerEmail = String(form.get("email") || "").trim();

      setSubmitting(true);
      const result = await bookAppointment({
        customerName: name,
        customerPhone: customerPhone || undefined,
        customerEmail: customerEmail || undefined,
        notes: reason || undefined,
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        timeZone: timezone,
        smsConsentTransactional: smsTransactional,
        smsConsentMarketing: smsMarketing,
      });
      setSubmitting(false);
      if ("error" in result) {
        setError(result.error);
        return;
      }
    } else {
      const label = String(form.get("label") || "").trim();
      setSubmitting(true);
      const result = await createBusyPeriod({
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        label: label || undefined,
      });
      setSubmitting(false);
      if ("error" in result) {
        setError(result.error);
        return;
      }
    }

    onSaved();
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-label={tab === "block" ? "Block time" : "Add appointment"}
    >
      <form method="dialog" onSubmit={handleSubmit}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <h2>{dayLabel}</h2>
          <button type="button" className="btn soft icon" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>

        {mode === "both" && (
          <div className="seg" role="group" style={{ marginBottom: 18 }}>
            <button
              type="button"
              aria-pressed={tab === "appointment"}
              onClick={() => setTab("appointment")}
            >
              Appointment
            </button>
            <button type="button" aria-pressed={tab === "block"} onClick={() => setTab("block")}>
              Block time
            </button>
          </div>
        )}

        <div className="g3" style={{ marginBottom: 14 }}>
          <label className="field">
            <span>Day</span>
            <input
              name="date"
              type="date"
              defaultValue={toDateInputValue(defaultDate)}
              onChange={handleDateChange}
            />
          </label>
          <label className="field">
            <span>Starts</span>
            <input name="start" type="time" step={1800} defaultValue={toTimeInputValue(defaultHour)} />
          </label>
          <label className="field">
            <span>Ends</span>
            <input
              name="end"
              type="time"
              step={1800}
              defaultValue={addMinutesToTimeInputValue(toTimeInputValue(defaultHour), 30)}
            />
          </label>
        </div>

        {tab === "appointment" ? (
          <>
            <label className="field">
              <span>Customer</span>
              <input name="name" type="text" placeholder="Name" required autoFocus />
            </label>
            <label className="field" style={{ marginTop: 10 }}>
              <span>Service</span>
              <input name="reason" type="text" placeholder="Check-up" />
            </label>
            <div className="g2" style={{ marginTop: 10 }}>
              <label className="field">
                <span>Phone (optional)</span>
                <input
                  name="phone"
                  type="tel"
                  placeholder="+15551234567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Email (optional)</span>
                <input name="email" type="email" />
              </label>
            </div>
            {phone.trim() && (
              <div style={{ marginTop: 14 }}>
                <SmsConsentFields
                  businessName={businessName}
                  transactional={smsTransactional}
                  marketing={smsMarketing}
                  onChangeTransactional={setSmsTransactional}
                  onChangeMarketing={setSmsMarketing}
                />
              </div>
            )}
          </>
        ) : (
          <label className="field">
            <span>Reason (optional)</span>
            <input name="label" type="text" placeholder="Lunch, personal appointment, holiday…" autoFocus />
          </label>
        )}

        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}

        <div className="row end">
          <button type="button" className="btn soft" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button className="btn" type="submit" disabled={submitting}>
            {submitting
              ? tab === "block"
                ? "Blocking…"
                : "Adding…"
              : tab === "block"
                ? "Block time"
                : "Add appointment"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
