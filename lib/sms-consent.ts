import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = SupabaseClient<any>;

export type ConsentType = "transactional" | "marketing";

// Bump this (and keep the old wording recoverable from history — never
// edit a past row's consent_text/consent_version in place) any time the
// wording below changes materially, so every sms_consents row stays an
// accurate record of exactly what a customer agreed to at the time.
export const CONSENT_VERSION = "v1";

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "";
}

// The actual legal wording shown next to every SMS consent checkbox in the
// product (booking form, customer form). Kept as one function so the UI,
// the stored consent_text audit value, and the Toll-Free Verification
// evidence panel can never drift from each other — all three call this.
export function buildConsentText(businessName: string, type: ConsentType): string {
  const name = businessName || "this business";
  const base =
    `By checking this box, I agree that ${name} may send me SMS text messages, ` +
    `including appointment confirmations, scheduling updates, job reminders and ` +
    `customer service messages, at the phone number provided. `;
  const marketing =
    `By checking this box, I agree that ${name} may also send me promotional and ` +
    `marketing SMS text messages at the phone number provided. `;
  const common =
    `Message frequency varies. Message and data rates may apply. Reply STOP to ` +
    `cancel at any time, or HELP for help. Consent is not a condition of any ` +
    `purchase. See our Privacy Policy (${appUrl()}/privacy) and Terms & Conditions ` +
    `(${appUrl()}/terms).`;
  return (type === "marketing" ? marketing : base) + common;
}

export type ConsentSource =
  | "staff_booking_form"
  | "staff_customer_form"
  | "sms_start_reply"
  | "public_website_form";

export type RecordConsentInput = {
  businessId: string;
  customerId?: string | null;
  phone: string;
  consentType: ConsentType;
  consentText: string;
  consentVersion?: string;
  source: ConsentSource;
  formReference?: string | null;
};

export type ConsentRow = {
  id: string;
  customerId: string | null;
  phone: string;
  consentType: ConsentType;
  status: "granted" | "revoked";
  consentGivenAt: string;
  consentSource: string;
  consentText: string;
  consentVersion: string;
  formReference: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  createdAt: string;
};

function mapRow(r: Record<string, unknown>): ConsentRow {
  return {
    id: r.id as string,
    customerId: (r.customer_id as string | null) ?? null,
    phone: r.phone as string,
    consentType: r.consent_type as ConsentType,
    status: r.status as "granted" | "revoked",
    consentGivenAt: r.consent_given_at as string,
    consentSource: r.consent_source as string,
    consentText: r.consent_text as string,
    consentVersion: r.consent_version as string,
    formReference: (r.form_reference as string | null) ?? null,
    revokedAt: (r.revoked_at as string | null) ?? null,
    revokedReason: (r.revoked_reason as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

// Records one new consent grant. A no-op (returns the existing row) when an
// active grant of this exact type already exists for this phone number in
// this business — this is what "avoid duplicate or conflicting consent
// records" means in practice: re-submitting an already-checked box from a
// form never creates a second active row (the partial unique index in
// 0017 would reject it anyway; this check just avoids a noisy error for
// what is, from the caller's point of view, a no-op).
export async function recordSmsConsent(
  supabase: DB,
  input: RecordConsentInput,
): Promise<ConsentRow | { error: string }> {
  const phone = input.phone.trim();
  if (!phone) return { error: "A phone number is required to record SMS consent." };

  const { data: existing } = await supabase
    .from("sms_consents")
    .select(
      "id, customer_id, phone, consent_type, status, consent_given_at, consent_source, consent_text, consent_version, form_reference, revoked_at, revoked_reason, created_at",
    )
    .eq("business_id", input.businessId)
    .eq("phone", phone)
    .eq("consent_type", input.consentType)
    .eq("status", "granted")
    .is("revoked_at", null)
    .maybeSingle();

  if (existing) return mapRow(existing);

  const { data, error } = await supabase
    .from("sms_consents")
    .insert({
      business_id: input.businessId,
      customer_id: input.customerId ?? null,
      phone,
      consent_type: input.consentType,
      status: "granted",
      consent_source: input.source,
      consent_text: input.consentText,
      consent_version: input.consentVersion ?? CONSENT_VERSION,
      form_reference: input.formReference ?? null,
    })
    .select(
      "id, customer_id, phone, consent_type, status, consent_given_at, consent_source, consent_text, consent_version, form_reference, revoked_at, revoked_reason, created_at",
    )
    .single();

  if (error || !data) {
    // A concurrent request for the same phone/type can race past the
    // existing-row check above — the partial unique index (0017) turns
    // that into a 23505 here rather than two active rows. Treat it the
    // same as finding it already existed.
    if (error?.code === "23505") {
      const { data: retried } = await supabase
        .from("sms_consents")
        .select(
          "id, customer_id, phone, consent_type, status, consent_given_at, consent_source, consent_text, consent_version, form_reference, revoked_at, revoked_reason, created_at",
        )
        .eq("business_id", input.businessId)
        .eq("phone", phone)
        .eq("consent_type", input.consentType)
        .eq("status", "granted")
        .is("revoked_at", null)
        .maybeSingle();
      if (retried) return mapRow(retried);
    }
    console.error("[recordSmsConsent] insert failed:", error);
    return { error: "Couldn't save SMS consent." };
  }

  return mapRow(data);
}

// The one check every outbound customer SMS must pass before sending —
// true only when there is a currently-active (granted, not revoked)
// consent row of this exact type for this phone number in this business.
// Never infers consent from a phone number existing on a customer record,
// a call having happened, or a booking having been made.
export async function hasActiveConsent(
  supabase: DB,
  opts: { businessId: string; phone: string; consentType: ConsentType },
): Promise<boolean> {
  if (!opts.phone) return false;
  const { data } = await supabase
    .from("sms_consents")
    .select("id")
    .eq("business_id", opts.businessId)
    .eq("phone", opts.phone)
    .eq("consent_type", opts.consentType)
    .eq("status", "granted")
    .is("revoked_at", null)
    .maybeSingle();
  return !!data;
}

// Called from the Twilio SMS webhook on a STOP reply (admin/service-role
// client only — see 0017's RLS policies, which grant no update/delete to
// `authenticated` at all). Revokes every currently-active grant (both
// transactional and marketing) for this phone number — STOP is a blanket
// opt-out, not type-specific. Marks the *existing* row revoked rather than
// deleting or replacing it, preserving the original grant's wording/
// timestamp/source for the audit trail.
export async function revokeAllConsent(
  supabase: DB,
  opts: { businessId: string; phone: string; reason: string },
): Promise<void> {
  const { error } = await supabase
    .from("sms_consents")
    .update({ status: "revoked", revoked_at: new Date().toISOString(), revoked_reason: opts.reason })
    .eq("business_id", opts.businessId)
    .eq("phone", opts.phone)
    .eq("status", "granted")
    .is("revoked_at", null);
  if (error) console.error("[revokeAllConsent] update failed:", error);
}

// Called from the Twilio SMS webhook on a START reply. Only restores
// *transactional* consent (a new granted row — never resurrecting the old
// revoked one, keeping both as distinct history) — marketing consent is
// deliberately separate and is never re-granted by a bare START, matching
// the "separate consent for promotional/marketing messages" requirement.
export async function restoreTransactionalConsentFromStart(
  supabase: DB,
  opts: { businessId: string; phone: string; customerId?: string | null; businessName: string },
): Promise<void> {
  const result = await recordSmsConsent(supabase, {
    businessId: opts.businessId,
    customerId: opts.customerId ?? null,
    phone: opts.phone,
    consentType: "transactional",
    consentText: buildConsentText(opts.businessName, "transactional") + " (Re-confirmed by customer's own START reply.)",
    source: "sms_start_reply",
  });
  if ("error" in result) console.error("[restoreTransactionalConsentFromStart] failed:", result.error);
}

export async function getConsentHistory(
  supabase: DB,
  opts: { businessId: string; customerId: string },
): Promise<ConsentRow[]> {
  const { data } = await supabase
    .from("sms_consents")
    .select(
      "id, customer_id, phone, consent_type, status, consent_given_at, consent_source, consent_text, consent_version, form_reference, revoked_at, revoked_reason, created_at",
    )
    .eq("business_id", opts.businessId)
    .eq("customer_id", opts.customerId)
    .order("created_at", { ascending: false });
  return (data ?? []).map(mapRow);
}
