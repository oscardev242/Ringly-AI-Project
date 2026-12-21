import type { PostCallAnalysisField } from "@/lib/retell";

// Shared between agent provisioning (lib/actions/phone.ts, which sends this
// to Retell) and the webhook's outcome derivation (which reads these exact
// field names back out of custom_analysis_data) — one source of truth so
// the two never drift apart.
//
// booking_intent and appointment_booked are deliberately separate fields:
// never collapse "caller asked to book" into "booked" (see
// deriveOutcome in app/api/webhooks/retell/route.ts).
export const CALL_ANALYSIS_FIELDS: PostCallAnalysisField[] = [
  {
    type: "string",
    name: "caller_intent",
    description:
      "A short phrase (a few words) describing why the caller called, e.g. 'leaking pipe', 'quote request', 'reschedule appointment'.",
    examples: ["leaking pipe", "quote request", "reschedule appointment", "general question"],
  },
  {
    type: "boolean",
    name: "booking_intent",
    description:
      "True if the caller asked to book, schedule, or arrange an appointment at any point in the call — regardless of whether one was actually confirmed.",
  },
  {
    type: "boolean",
    name: "appointment_booked",
    description:
      "True ONLY if the agent actually confirmed a specific day and time for an appointment with the caller during this call. False if the caller merely asked about booking but no specific time was confirmed, or the agent said someone would follow up instead.",
  },
  {
    type: "boolean",
    name: "emergency",
    description:
      "True if the caller described an urgent safety issue (e.g. active leak, no power or heat, gas smell) that the agent treated as an emergency.",
  },
  {
    type: "string",
    name: "caller_name",
    description: "The caller's name, if they gave one during the call. Empty string if not given.",
  },
  {
    type: "string",
    name: "caller_address",
    description:
      "The job/service address the caller gave, if any (street address or at least suburb/area). Empty string if not given.",
  },
  {
    type: "string",
    name: "job_type",
    description:
      "A short phrase for the kind of job this is, e.g. 'burst pipe', 'no hot water', 'routine inspection'. Empty string if unclear.",
  },
  {
    type: "string",
    name: "urgency_reason",
    description:
      "ONLY if emergency is true: a short phrase for why, e.g. 'active gas leak', 'no heat and a newborn in the house'. Empty string otherwise.",
  },
  {
    type: "boolean",
    name: "spam",
    description:
      "True if the call was spam, a robocall, a wrong number, or not a genuine customer inquiry.",
  },
  {
    type: "boolean",
    name: "message_taken",
    description:
      "True if the agent took a message (name, callback number, and reason) for the business to follow up on, without resolving the request itself.",
  },
  {
    type: "boolean",
    name: "transfer_requested",
    description: "True if the caller asked to speak to a real person, or the situation called for it.",
  },
  {
    type: "boolean",
    name: "transfer_completed",
    description:
      "True if the agent actually used the transfer_to_business tool to connect the caller to the business's phone number during this call.",
  },
];
