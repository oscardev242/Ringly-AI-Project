"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { findOrCreateCustomer } from "@/lib/customers";
import { recordSmsConsent } from "@/lib/sms-consent";
import { buildPublicOptInDisclosure } from "@/lib/sms-consent-public-wording";

// Not the shared CONSENT_VERSION in lib/sms-consent.ts (that one tracks the
// staff-facing forms' own wording) — this form has different, Twilio-exact
// wording, so it gets its own version lineage.
const PUBLIC_FORM_CONSENT_VERSION = "public-v1";
const MAX_FIELD_LENGTH = 200;

export type PublicOptInInput = {
  businessName: string;
  customerName: string;
  phone: string;
  consent: boolean;
};

export type PublicOptInResult = { ok: true } | { error: string };

// Real-world mobile numbers vary in format by country (this form serves any
// participating home-service business, not just one country) — this is a
// deliberately permissive but real check: strips common separators, then
// requires a plausible digit count. Not a carrier lookup, just enough to
// reject obvious typos/garbage before it ever reaches a database row.
function normalizePhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, "");
  if (!/^\+?\d{7,15}$/.test(cleaned)) return null;
  return cleaned;
}

// The public, unauthenticated submission handler behind /sms-consent's real
// opt-in form. Runs as the admin client (same pattern as every webhook in
// this app) because an anonymous website visitor has no Supabase session to
// satisfy the staff/owner-only RLS insert policies on customers/sms_consents
// — authorization here is enforced in this function's own code (must match
// a real, existing business; nothing is ever fabricated), not by RLS.
export async function submitPublicSmsOptIn(input: PublicOptInInput): Promise<PublicOptInResult> {
  const businessName = input.businessName?.trim().slice(0, MAX_FIELD_LENGTH);
  const customerName = input.customerName?.trim().slice(0, MAX_FIELD_LENGTH);

  if (!businessName) return { error: "Business name is required." };
  if (!customerName) return { error: "Your name is required." };
  if (!input.phone?.trim()) return { error: "A mobile phone number is required." };

  const phone = normalizePhone(input.phone);
  if (!phone) return { error: "Enter a valid mobile phone number." };

  const supabase = createAdminClient();

  // Exact match only (never ILIKE) — a customer-supplied string must never
  // be used as a SQL LIKE pattern. No match means no record is created: this
  // form never invents a business to attach consent/enquiry data to.
  const { data: businesses } = await supabase
    .from("businesses")
    .select("id, name")
    .eq("name", businessName)
    .limit(1);
  const business = businesses?.[0];

  if (!business) {
    return {
      error: `We couldn't find a registered business named "${businessName}". Check the spelling with them directly.`,
    };
  }

  const customerResult = await findOrCreateCustomer(supabase, {
    businessId: business.id,
    phone,
    name: customerName,
  });
  if ("error" in customerResult) return { error: customerResult.error };

  // Consent is optional and separate from the enquiry itself — the
  // customer/enquiry row above is always created on submit; this only runs
  // when the box was actually checked.
  if (input.consent) {
    const result = await recordSmsConsent(supabase, {
      businessId: business.id,
      customerId: customerResult.customerId,
      phone,
      consentType: "transactional",
      consentText: buildPublicOptInDisclosure(business.name),
      consentVersion: PUBLIC_FORM_CONSENT_VERSION,
      source: "public_website_form",
      formReference: "/sms-consent",
    });
    if ("error" in result) return { error: result.error };
  }

  return { ok: true };
}
