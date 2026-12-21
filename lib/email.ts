import "server-only";

export type EnterpriseLead = {
  firstName: string;
  email: string;
  businessName: string;
  businessType: string;
  phone: string | null;
  website: string | null;
};

// Enterprise has no Stripe price — it's arranged by sales. This notifies
// the team directly via Resend's HTTP API instead of going through
// checkout. Fails loudly (doesn't fake success) if either env var needed
// to send it is missing.
export async function sendEnterpriseLeadEmail(
  lead: EnterpriseLead,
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
    console.error(`[sendEnterpriseLeadEmail] Missing ${missing} in .env.local.`);
    return {
      error:
        "We couldn't send this to our team automatically. Please email us directly to set up an Enterprise plan.",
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
      subject: `Enterprise plan interest: ${lead.businessName}`,
      text: [
        `${lead.firstName} (${lead.email}) selected the Enterprise plan at signup.`,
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
    console.error("[sendEnterpriseLeadEmail] Resend API error:", res.status, await res.text());
    return {
      error: "Couldn't send your request to our team. Please try again or email us directly.",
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
