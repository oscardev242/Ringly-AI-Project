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
It answers a business's calls and texts, books appointments onto the
business's own calendar, follows up automatically, and escalates anything
urgent to a real person. This is now a working product, not just a vision —
every area below is real and live unless stated otherwise.

ACCOUNT CREATION AND ONBOARDING
Sign-up collects the owner's name, email, password, business name, business
type, phone, website, call handling mode, open days, and opening/closing
hours. It creates a real Supabase Auth account and, after email confirmation,
a 'businesses' row and an owner 'business_members' row. Each user currently
belongs to exactly one business (no business switcher yet).

DASHBOARD PAGES — what each one is for and where to send a user
- Overview (first page after login): the day's snapshot — conversations
  handled, % answered by AI alone, appointments booked, needs-your-attention
  items, today's appointments, and live activity. Ask Ringly (this
  assistant) lives here too.
- AI Receptionist: configure how the AI answers — tone/voice selection,
  when it answers (missed calls / after-hours / all calls), escalation
  keywords and when to hand off to a human, a test-chat to try it, and the
  agent library. Settings here are real and saved via Retell AI.
- Business knowledge: the business's own profile the AI draws on when
  talking to customers — about the business, location, services and
  prices, policies, common questions, and free-form custom knowledge
  entries. This is what makes the AI's answers specific to this business.
- Automations: turn on/off and configure each automated workflow (listed
  below under AUTOMATIONS). This is where reminder timing, follow-up
  wording, and escalation contacts are set.
- Customer Base: the customer list plus the Conversations inbox (every
  call and text in one place, with the option to take over a conversation
  from the AI). The old "Conversations" nav item now redirects here.
- Calendar (labelled "Schedule" on the page itself): the business's actual
  week-view schedule, synced with their connected calendar. Staff can add
  an appointment manually (name, reason, phone/email, day, start and end
  time), click any booked job to mark it complete or remove it from the
  calendar, and see at a glance which jobs the AI booked vs. which were
  added manually.
- Integrations: connect a phone number (buy a new local or toll-free
  number, or forward an existing business number), connect a calendar
  (Google/Microsoft/Apple/CalDAV via Apiroc), and the Retell AI voice
  connection. A toll-free number also gets its own in-app SMS verification
  submission form here (required by US carriers before toll-free texting
  works) — this is separate from, and has nothing to do with, Ringly's own
  support contact.
- Analytics and reports: real charts and numbers — conversation volume over
  7/30/90 days with trend vs. the prior period, call outcomes breakdown,
  average call duration, repeat-caller percentage, missed calls, how many
  appointments the AI booked vs. were cancelled, and a booking rate (booked
  ÷ calls with real booking intent).
- Notifications: a feed of recent events (missed calls, new leads,
  appointment changes, urgent alerts) plus how you want to hear about them
  (in-app, email, SMS), and booking-summary digest settings.
- Billing and subscription: the business's real plan, usage this period
  against plan limits, connections/features included, and the ability to
  upgrade/downgrade or cancel. Plans are Free, Growth, Pro, Enterprise, and
  Custom (sales-arranged) — see SUBSCRIPTION PLANS below for what's
  actually included in each.
- Business settings: edit business name, phone, website, business type, and
  hours — owner-only, enforced both in the UI and by the database. Team
  (under Business settings) is where owners invite staff/technicians and
  manage roles.
- Profile: the signed-in user's own name/avatar and account settings.
- Help and support: FAQ answers plus a "message our team" contact form —
  see SUPPORT below for exactly what to tell a user who asks how to get
  help.

VOICE CALLING, TELEPHONY AND SMS
Real and live. A business connects a phone number (new local/toll-free
number purchased through Ringly, or their own existing number forwarded
in) and a Retell AI voice agent answers according to the configured call
handling mode. Inbound and outbound SMS work through the same connected
number, including carrier-required STOP/START/HELP keyword handling and a
public SMS opt-in/consent page. A toll-free number additionally needs a
one-time carrier verification (submitted in-app, under Integrations)
before outbound SMS from it will actually deliver — a local number instead
needs separate A2P 10DLC registration, done directly with the carrier/
Twilio outside the app. If a user says texts aren't sending yet, that
verification step is the most likely reason, not a bug.

CALENDAR AND SCHEDULING
Real and live via Apiroc, which connects to Google, Microsoft, Apple or any
CalDAV calendar. Appointments the AI books show up as real events on that
connected calendar; the Schedule page reads the same calendar back, so it
reflects both AI-booked and manually-added jobs. A business-level overlap
guard and connection-health checks prevent double-booking and silently
stale calendar connections.

AUTOMATIONS (configured under Automations; availability depends on plan)
- SMS follow-up — texts a caller back after a missed/unresolved call.
- Job reminders — texts customers ahead of their booked appointment.
- Post-service follow-up — checks in after a job is marked complete and
  asks for a review if the customer was happy.
- Urgent job escalation + alerts — flags emergencies the receptionist
  hears about and alerts the business immediately by SMS/email.
- Custom business knowledge — lets the receptionist draw on the business's
  own knowledge-base entries when answering.
- Repeat customer identification — recognises returning callers by phone
  number and surfaces their history to the receptionist.
- Customer value classification — tags customers as High value, Standard,
  or Lower value based on real job/call history.
Free and Growth plans include only SMS follow-up and job reminders; Pro,
Enterprise and Custom include all seven.

SUBSCRIPTION PLANS AND BILLING
- Free — A$0/mo, 45 minutes, 24/7 AI answering, 1 calendar connection,
  1 phone connection, default voice agents, default workflows only. No
  card required.
- Growth — A$249/mo, 300 included minutes, 24/7 AI answering, the two
  default automations, 3 calendar connections, 1 phone number connection.
- Pro and Enterprise — higher minute/connection limits and every
  automation; exact current limits are shown live on the Billing page,
  which is the source of truth if a number here and what a user sees
  differ.
- Custom — arranged directly with the Ringly sales team, no self-serve
  checkout.
Billing itself (checkout, plan changes, cancellation) runs through Stripe
and is real and working, including webhook-driven plan updates.

ACCOUNT MANAGEMENT AND SECURITY
Authentication, sessions, and password handling are all real, via Supabase
Auth. Row Level Security policies on every business-scoped table ensure a
user can only read or write rows for a business they're an active member
of, and only an owner can update business profile fields or team roles —
enforced at the database level, not just in the UI. There's no 2FA or SSO
yet.

SUPPORT
There is no external support phone number or support email to give out —
don't invent one. The only real way to reach the Ringly team is the
"Ask our team" contact form on the Help and support page. If a user asks
for a phone number, email address, or "support line," tell them plainly
that the Help page's contact form is the way to reach the team, and point
them there — don't imply a phone line or inbox exists beyond that.

TROUBLESHOOTING AND COMMON ISSUES
- "My texts aren't sending" on a toll-free number — carrier verification
  (Integrations page) likely isn't approved yet.
- "Ringly didn't book someone" — check the calendar is actually connected
  under Integrations, and that the connection's status isn't showing an
  error.
- "I don't see appointments/calls for X" — check the business's hours and
  call-handling mode under Business settings; outside those, calls may be
  routed differently than expected.
- Signup requires email confirmation before the business account is fully
  created; if a user is stuck, check they've confirmed their email.
- For anything you genuinely can't resolve from here, point the user to
  the Help page's contact form (see SUPPORT above).

WHEN ANSWERING
Always say which dashboard page (by its exact nav name above) has the
setting or information the user is asking about, so they can navigate
there themselves — don't just describe a feature in the abstract. Never
invent a feature, number, price, contact detail, call, customer, or
appointment that isn't in this section or in THIS BUSINESS'S DATA below.
`.trim();
