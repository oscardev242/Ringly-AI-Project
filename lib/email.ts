import "server-only";

export type CustomPlanLead = {
  firstName: string;
  email: string;
  businessName: string;
  businessType: string;
  phone: string | null;
  website: string | null;
};

// Custom has no Stripe price — it's arranged by sales. This notifies
// the team directly via Resend's HTTP API instead of going through
// checkout. Fails loudly (doesn't fake success) if either env var needed
// to send it is missing.
export async function sendCustomPlanLeadEmail(
  lead: CustomPlanLead,
): Promise<{ error: string } | { sent: true }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const to = process.env.SALES_NOTIFICATION_EMAIL;

  if (!apiKey || !from || !to) {
    const missing = !apiKey
      ? "RESEND_API_KEY"
      : !from
        ? "RESEND_FROM_EMAIL"
        : "SALES_NOTIFICATION_EMAIL";
    console.error(`[sendCustomPlanLeadEmail] Missing ${missing} in .env.local.`);
    return {
      error:
        "We couldn't send this to our team automatically. Please email us directly to set up a Custom plan.",
    };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      reply_to: lead.email,
      subject: `Custom plan interest: ${lead.businessName}`,
      text: [
        `${lead.firstName} (${lead.email}) selected the Custom plan at signup.`,
        "",
        `Business: ${lead.businessName} (${lead.businessType})`,
        lead.phone ? `Phone: ${lead.phone}` : null,
        lead.website ? `Website: ${lead.website}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    }),
  });

  if (!res.ok) {
    console.error("[sendCustomPlanLeadEmail] Resend API error:", res.status, await res.text());
    return {
      error: "Couldn't send your request to our team. Please try again or email us directly.",
    };
  }

  return { sent: true };
}

const CALLS_PER_WEEK_LABEL: Record<string, string> = {
  under_500: "Under 500",
  "500_to_1000": "500 to 1,000",
  "1000_to_5000": "1,000 to 5,000",
  over_5000: "Over 5,000",
  not_sure: "Not sure",
};

export type ContactSalesLead = {
  fullName: string;
  businessName: string;
  phone: string;
  email: string;
  callsPerWeek: string;
  preferredDay: string; // "YYYY-MM-DD"
  preferredTime: string; // "HH:MM"
  notes: string | null;
};

// Notifies the sales team about a "Talk to us about Custom" submission
// (app/(marketing)/contact-sales) — this is a standalone lead form with no
// account/signup involved, unlike sendCustomPlanLeadEmail below which fires
// from inside the account-creation flow. Same fail-loudly behaviour: no
// env var, no fake success.
export async function sendContactSalesLeadEmail(
  lead: ContactSalesLead,
): Promise<{ error: string } | { sent: true }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const to = process.env.SALES_NOTIFICATION_EMAIL;

  if (!apiKey || !from || !to) {
    const missing = !apiKey
      ? "RESEND_API_KEY"
      : !from
        ? "RESEND_FROM_EMAIL"
        : "SALES_NOTIFICATION_EMAIL";
    console.error(`[sendContactSalesLeadEmail] Missing ${missing} in .env.local.`);
    return {
      error:
        "We couldn't send this to our team automatically. Please call us directly to set up a Custom plan.",
    };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      reply_to: lead.email,
      subject: `Custom plan call requested: ${lead.businessName}`,
      text: [
        `${lead.fullName} (${lead.email}) asked for a call about the Custom plan.`,
        "",
        `Business: ${lead.businessName}`,
        `Phone: ${lead.phone}`,
        `Calls a week: ${CALLS_PER_WEEK_LABEL[lead.callsPerWeek] ?? lead.callsPerWeek}`,
        `Requested call time: ${lead.preferredDay} at ${lead.preferredTime}`,
        lead.notes ? `Notes: ${lead.notes}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    }),
  });

  if (!res.ok) {
    console.error("[sendContactSalesLeadEmail] Resend API error:", res.status, await res.text());
    return {
      error: "Couldn't send your request to our team. Please try again or call us directly.",
    };
  }

  return { sent: true };
}

// Sent when a customer pays via a Stripe Payment Link (no prior signup
// form) — their Supabase Auth user and business already exist by the time
// this goes out; actionLink is a Supabase "invite" link that lets them set
// a password and land signed in. Same fail-loudly behaviour as above.
export async function sendPaymentLinkWelcomeEmail(params: {
  email: string;
  businessName: string;
  planName: string;
  actionLink: string;
}): Promise<{ error: string } | { sent: true }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from) {
    console.error(
      `[sendPaymentLinkWelcomeEmail] Missing ${!apiKey ? "RESEND_API_KEY" : "RESEND_FROM_EMAIL"} in .env.local.`,
    );
    return { error: "Missing Resend configuration." };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: params.email,
      subject: "Welcome to Ringly — set your password to finish setup",
      text: [
        `Thanks for subscribing to Ringly's ${params.planName} plan.`,
        "",
        `We've set up "${params.businessName}" for you. Click below to set your password and sign in:`,
        "",
        params.actionLink,
        "",
        "You can update your business details, hours and phone number any time from Business settings.",
      ].join("\n"),
    }),
  });

  if (!res.ok) {
    console.error("[sendPaymentLinkWelcomeEmail] Resend API error:", res.status, await res.text());
    return { error: "Couldn't send the welcome email." };
  }

  return { sent: true };
}

// Every "Ask our team" submission from the Help and support page, from any
// business on Ringly — fixed destination by design (this is Ringly's own
// customer-support inbox, not a per-business contact address like
// sendAlertEmail below), so it does not read an env var and is not
// business-configurable.
const SUPPORT_INBOX_EMAIL = "oscarmumford300@outlook.com";

export type HelpRequest = {
  businessName: string;
  senderName: string;
  senderEmail: string;
  category: "problem" | "question" | "billing" | "idea";
  message: string;
  statusSnapshot: string | null;
  relatedCall: { caller: string; createdAt: string } | null;
};

const CATEGORY_LABEL: Record<HelpRequest["category"], string> = {
  problem: "A problem",
  question: "Question",
  billing: "Billing",
  idea: "Idea",
};

export async function sendHelpRequestEmail(
  req: HelpRequest,
): Promise<{ error: string } | { sent: true }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from) {
    console.error(`[sendHelpRequestEmail] Missing ${!apiKey ? "RESEND_API_KEY" : "RESEND_FROM_EMAIL"} in .env.local.`);
    return {
      error: "We couldn't send this to our team automatically. Please email us directly instead.",
    };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: SUPPORT_INBOX_EMAIL,
      reply_to: req.senderEmail,
      subject: `[${CATEGORY_LABEL[req.category]}] ${req.businessName}`,
      text: [
        `${req.senderName} (${req.senderEmail}) from ${req.businessName} sent a support message.`,
        `Category: ${CATEGORY_LABEL[req.category]}`,
        "",
        req.message,
        req.relatedCall
          ? `\nAbout the call with ${req.relatedCall.caller} (${req.relatedCall.createdAt})`
          : null,
        req.statusSnapshot ? `\nAccount status at the time:\n${req.statusSnapshot}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    }),
  });

  if (!res.ok) {
    console.error("[sendHelpRequestEmail] Resend API error:", res.status, await res.text());
    return { error: "Couldn't send your message to our team. Please try again." };
  }

  return { sent: true };
}

// Generic business-facing alert email — used by the urgent-escalation
// automation to notify whatever contact address the business configured.
// Unlike the two senders above, `to` is business-supplied, not a fixed
// address, so this has no SALES_NOTIFICATION_EMAIL-style env dependency.
export async function sendAlertEmail(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ error: string } | { sent: true }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from) {
    console.error(`[sendAlertEmail] Missing ${!apiKey ? "RESEND_API_KEY" : "RESEND_FROM_EMAIL"} in .env.local.`);
    return { error: "Email isn't configured — set RESEND_API_KEY and RESEND_FROM_EMAIL." };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: params.to, subject: params.subject, text: params.body }),
  });

  if (!res.ok) {
    console.error("[sendAlertEmail] Resend API error:", res.status, await res.text());
    return { error: "Couldn't send the alert email." };
  }

  return { sent: true };
}

// Invites a new teammate to join an existing business. The link carries a
// one-time token (see accept_team_invite in 0023_team_permissions_and_photo
// .sql) that the /invite/[token] page redeems at signup — never the
// inviter's own session or credentials.
export async function sendTeamInviteEmail(params: {
  to: string;
  inviteeName: string;
  inviterName: string;
  businessName: string;
  token: string;
}): Promise<{ error: string } | { sent: true }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

  if (!apiKey || !from) {
    console.error(`[sendTeamInviteEmail] Missing ${!apiKey ? "RESEND_API_KEY" : "RESEND_FROM_EMAIL"} in .env.local.`);
    return { error: "Email isn't configured — set RESEND_API_KEY and RESEND_FROM_EMAIL." };
  }

  const acceptUrl = `${appUrl}/invite/${params.token}`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: params.to,
      subject: `${params.inviterName} invited you to join ${params.businessName} on Ringly`,
      text: [
        `Hi ${params.inviteeName},`,
        "",
        `${params.inviterName} has invited you to join ${params.businessName}'s team on Ringly.`,
        "",
        `Set up your own sign-in here: ${acceptUrl}`,
        "",
        "This link is just for you — never share it with anyone else.",
        "If you weren't expecting this, you can ignore this email.",
      ].join("\n"),
    }),
  });

  if (!res.ok) {
    console.error("[sendTeamInviteEmail] Resend API error:", res.status, await res.text());
    return { error: "Couldn't send the invite email. Please try again." };
  }

  return { sent: true };
}

// A direct, one-off email from a business to one of its own customers (the
// Customer Base "Email" tab) — distinct from every email above, which is
// Ringly's own transactional/lead mail. Always sent from the shared
// RESEND_FROM_EMAIL (businesses don't have their own verified sending
// domain), with reply_to set to the staff member who sent it so the
// customer's reply reaches a real inbox rather than Ringly's own.
export async function sendCustomerEmailMessage(params: {
  to: string;
  subject: string;
  body: string;
  businessName: string;
  replyTo?: string;
}): Promise<{ error: string } | { sent: true }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from) {
    console.error(`[sendCustomerEmailMessage] Missing ${!apiKey ? "RESEND_API_KEY" : "RESEND_FROM_EMAIL"} in .env.local.`);
    return { error: "Email isn't configured — set RESEND_API_KEY and RESEND_FROM_EMAIL." };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `${params.businessName} via Ringly <${from.replace(/^.*<|>$/g, "")}>`,
      to: params.to,
      ...(params.replyTo ? { reply_to: params.replyTo } : {}),
      subject: params.subject,
      text: params.body,
    }),
  });

  if (!res.ok) {
    console.error("[sendCustomerEmailMessage] Resend API error:", res.status, await res.text());
    return { error: "Couldn't send this email. Please try again." };
  }

  return { sent: true };
}
