// Plain constants/types for notifications, kept out of
// lib/actions/notifications.ts because that file is "use server" — every
// export of a "use server" module must be an async Server Action, which a
// const array (ALERT_TYPES) isn't.

export type NotificationType =
  | "new_lead"
  | "handoff"
  | "missed_call"
  | "appointment_change"
  | "billing_issue"
  | "negative_feedback";

export type NotificationRow = {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
};

export const ALERT_TYPES: { key: NotificationType; label: string }[] = [
  { key: "new_lead", label: "New lead" },
  { key: "handoff", label: "Handoff to a person" },
  { key: "missed_call", label: "Missed call" },
  { key: "appointment_change", label: "Appointment booked or changed" },
  { key: "billing_issue", label: "Payment or plan issue" },
  { key: "negative_feedback", label: "Customer wasn't happy" },
];

export type Channel = "email" | "text" | "push";
export type NotificationPrefs = Record<NotificationType, Record<Channel, boolean>>;

export function defaultNotificationPrefs(): NotificationPrefs {
  const prefs = {} as NotificationPrefs;
  for (const { key } of ALERT_TYPES) {
    prefs[key] = { email: true, text: false, push: false };
  }
  return prefs;
}
