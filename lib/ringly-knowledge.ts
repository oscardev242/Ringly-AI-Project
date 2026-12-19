// Static description of what Ringly actually is and what's actually built,
// for Ask Ringly's system prompt. This is written and maintained by hand —
// there's no doc-generation pipeline. Whenever a dashboard page, schema
// table, or integration changes in a way a user-facing answer would get
// wrong, update the matching section here in the same change.
//
// Keep every claim here checked against the real code (migrations, routes,
// pages) rather than the aspirational product plan — a feature that's only
// configured (an API key exists) is not the same as a feature that's wired
// up (a page actually calls it).

export const RINGLY_PLATFORM_KNOWLEDGE = `
WHAT RINGLY IS
Ringly is an AI-receptionist product for local service/trades businesses
(plumbing, electrical, HVAC, roofing, locksmith, pest control, and similar).
The idea: Ringly answers a business's calls, texts and emails, books
appointments, and hands anything risky or unclear off to a human — so the
business never misses a call. That is the product vision; the section below
says exactly which parts of it exist in the running app today.

ACCOUNT CREATION AND ONBOARDING (built and working)
Sign-up collects: the owner's first name, email, password (min 8 characters,
must include a number), business name, business type, phone, website, a call
handling mode (missed calls / after-hours / all calls), which days the
business is open, and opening/closing times. It creates a real Supabase Auth
account and, once the user confirms their email, a 'businesses' row and an
owner 'business_members' row. Login is real email+password auth via Supabase.
Each user currently belongs to exactly one business (no business switcher
yet — that's a known single-business-per-user limitation).

DASHBOARD PAGES — what's real vs. a placeholder shell today
- Overview: real greeting and business name, honest zero-state KPIs
  (conversations/appointments/reply time), and Ask Ringly itself. No calls
  have ever been recorded, so these are genuinely zero, not hidden data.
- AI Receptionist: a configuration *preview* — tone selector, escalation
  keywords, and a working test-chat — but nothing here is saved yet. There
  is no database table for receptionist config, so changes don't persist
  between visits.
- Business knowledge: placeholder shell. No knowledge-base table exists yet,
  so the AI receptionist has nothing stored to answer customer questions
  from (outside of what Ask Ringly itself knows, described below).
- Conversations, Customers, Calendar, Integrations, Analytics and reports,
  Notifications: all honest empty-state shells. There is no database table
  yet for calls, conversations, customers, appointments, or bookings, and no
  working connection to Twilio, Retell, or a calendar provider — so these
  pages correctly show "nothing yet" rather than fabricated activity.
- Billing and subscription: shows the business's real 'plan_id' (a
  placeholder tier key — "unset" until a real plan is chosen). Stripe
  credentials are configured in the environment, but no checkout flow,
  webhook handler, or invoice history is wired up yet.
- Business settings: real and working. The owner can edit business name,
  phone, website, and hours; changes are saved to the database through a
  server action, gated so only the owner role can submit it (enforced both
  in the UI and by the database's Row Level Security policy).
- Team (under Business settings): real and working. Owners can invite team
  members; 'business_members' rows track role (owner/staff/technician) and
  status (invited/active).
- Help and support: static FAQ content plus a contact form (the form isn't
  wired to a real send yet).

VOICE CALLING, CALL FORWARDING, RECORDINGS AND TRANSCRIPTS
Not built yet. Twilio and Retell AI credentials are configured in the
server environment, confirmed working, but no code in this app calls either
service yet — there's no phone number provisioning, no call routing, no
recording storage, and no transcript pipeline. If asked about a specific
call, recording, or transcript, say plainly that call handling isn't live
yet rather than describing it as if it exists.

BUSINESS HOURS AND EMERGENCY HANDLING
Business hours (open days, opening/closing time) and a call-handling mode
(missed / after-hours / all) are real, stored fields, editable from Business
settings. There's no separate "emergency" detection or escalation logic
built yet beyond the escalation-keywords list in the AI Receptionist preview
page, which isn't persisted or connected to any live call handling.

INTEGRATIONS
Twilio (calling/SMS), Retell AI (voice AI agent), Apiroc (unified calendar),
Resend (email), Stripe (billing), and OpenAI (this assistant) all have
working credentials configured server-side. Of these, only OpenAI is
actually wired into a user-facing feature today (Ask Ringly). The
Integrations dashboard page is a placeholder showing everything as "not
connected yet," which is accurate — there's no OAuth/connect flow built for
any provider yet.

SUBSCRIPTION PLANS, PRICING AND BILLING
No real pricing tiers have been finalized. The database has a 'plan_id'
field with a placeholder default of "unset." Any specific prices or plan
names you might see in design references are placeholders, not the final
offering — don't state specific prices as fact.

ACCOUNT MANAGEMENT AND SECURITY
Authentication, sessions, and password handling are all real, via Supabase
Auth. Row Level Security policies on every business-scoped table ensure a
user can only read or write rows for a business they're an active member
of, and only an owner can update business profile fields — enforced at the
database level, not just in the UI. There's no 2FA, SSO, or audit-log UI
yet, though an 'audit_log' table exists in the schema for future use.

TROUBLESHOOTING AND COMMON ISSUES
- "I don't see any calls/customers/appointments" — expected right now;
  those features aren't built yet, not a bug.
- "My AI Receptionist settings didn't save" — expected; that page is a
  preview only, nothing persists yet.
- "I can't connect Twilio/Google Calendar/etc." — expected; no connect flow
  exists yet for any integration.
- Signup requires email confirmation before the business account is fully
  created; if a user is stuck, check they've confirmed their email.

PLATFORM LIMITATIONS AND WHAT'S COMING NEXT
In rough order, the biggest gaps are: calls/conversations/customers/
appointments tables and real-time inbox, AI receptionist config persistence
and a real knowledge base, telephony (Twilio number provisioning + Retell
agent wiring), calendar integration (Apiroc), and billing (Stripe checkout
and webhooks). None of these are scheduled with firm dates — if asked
"when," say they're planned but not yet scheduled, don't invent a date.
`.trim();
