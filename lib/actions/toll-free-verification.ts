"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { submitTollFreeVerification, getTollFreeVerificationStatus } from "@/lib/twilio";
import { buildConsentText } from "@/lib/sms-consent";

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "";
}

// Real, non-fabricated evidence to copy into Twilio's own toll-free
// verification form: our actual public Privacy/Terms URLs, the public page
// showing the real consent form and wording (app/sms-consent/page.tsx —
// the live SmsConsentFields component, not a mockup), and a snapshot of
// the transactional consent text itself.
function getConsentEvidence(businessName: string) {
  return {
    privacyPolicyUrl: `${appUrl()}/privacy`,
    termsUrl: `${appUrl()}/terms`,
    consentFormUrl: `${appUrl()}/sms-consent?business=${encodeURIComponent(businessName)}`,
    consentWordingSnapshot: buildConsentText(businessName, "transactional"),
  };
}

type ActionState = { error: string } | undefined;

export type TollFreeVerificationView = {
  status: "not_submitted" | "pending" | "approved" | "rejected" | "action_required";
  rejectionReason: string | null;
  submittedAt: string | null;
  evidence: {
    privacyPolicyUrl: string;
    termsUrl: string;
    consentFormUrl: string;
    consentWordingSnapshot: string | null;
  };
  // Best-known values for every field the form asks for, so the owner only
  // has to review and correct rather than type from a blank form: on a
  // first-ever submission these come from the business's own profile
  // (already entered at signup / in Settings / Business knowledge); on a
  // resubmission they're exactly what was last sent to Twilio, so fixing a
  // rejection only means editing the one field that was actually wrong.
  prefill: SubmitVerificationInput;
};

// Reads this number's verification row, and — if it's still pending — does
// a live Twilio status check first, same pattern as getPhoneStatus /
// getRetellConnectionStatus elsewhere in this app (no webhook backs this
// status; Twilio approval happens asynchronously on their side).
// First-ever submission has no prior answers to fall back on, so this pulls
// together everything the business has already told Ringly elsewhere
// (Settings, Business knowledge, the account's own name/email) into the
// same shape the form needs — the owner only has to add the handful of
// fields Ringly genuinely has no source for yet (street/city/state/ZIP,
// last name if it predates last_name being captured at signup).
async function buildProfilePrefill(
  supabase: Awaited<ReturnType<typeof createClient>>,
  businessId: string,
): Promise<SubmitVerificationInput> {
  const [{ data: user }, { data: business }, { data: knowledge }] = await Promise.all([
    supabase.auth.getUser().then((r) => ({ data: r.data.user })),
    supabase.from("businesses").select("name, phone, website").eq("id", businessId).maybeSingle(),
    supabase.from("business_knowledge").select("address, suburb").eq("business_id", businessId).maybeSingle(),
  ]);

  const businessName = business?.name ?? "";

  return {
    businessName,
    businessStreetAddress: knowledge?.address ?? "",
    businessCity: knowledge?.suburb ?? "",
    businessStateRegion: "",
    businessPostalCode: "",
    website: business?.website ?? "",
    useCaseSummary: businessName
      ? `Appointment confirmations, job reminders, and service updates sent to ${businessName}'s customers who have opted in.`
      : "",
    contactFirstName: (user?.user_metadata?.first_name as string | undefined) ?? "",
    contactLastName: (user?.user_metadata?.last_name as string | undefined) ?? "",
    contactEmail: user?.email ?? "",
    contactPhone: business?.phone ?? "",
  };
}

export async function getVerificationStatus(
  phoneConnectionId: string,
): Promise<TollFreeVerificationView | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const evidence = getConsentEvidence(membership.businessName);

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("toll_free_verifications")
    .select(
      "status, rejection_reason, submitted_at, twilio_verification_sid, privacy_policy_url, terms_url, consent_wording_snapshot, business_name, business_street_address, business_city, business_state_region, business_postal_code, website, use_case_summary, contact_first_name, contact_last_name, contact_email, contact_phone",
    )
    .eq("phone_connection_id", phoneConnectionId)
    .eq("business_id", membership.businessId)
    .maybeSingle();

  if (!row) {
    const prefill = await buildProfilePrefill(supabase, membership.businessId);
    return { status: "not_submitted", rejectionReason: null, submittedAt: null, evidence, prefill };
  }

  const rowEvidence = {
    privacyPolicyUrl: row.privacy_policy_url ?? evidence.privacyPolicyUrl,
    termsUrl: row.terms_url ?? evidence.termsUrl,
    // Not stored on the row — it's a live link, not a frozen audit value
    // like the wording snapshot below, so always reflect the current URL.
    consentFormUrl: evidence.consentFormUrl,
    consentWordingSnapshot: row.consent_wording_snapshot ?? evidence.consentWordingSnapshot,
  };

  // Resubmitting after a rejection: prefill with exactly what was sent last
  // time, not a blank form — fixing a rejection should mean correcting the
  // one field Twilio flagged, not retyping all eleven from scratch.
  const prefill: SubmitVerificationInput = {
    businessName: row.business_name ?? "",
    businessStreetAddress: row.business_street_address ?? "",
    businessCity: row.business_city ?? "",
    businessStateRegion: row.business_state_region ?? "",
    businessPostalCode: row.business_postal_code ?? "",
    website: row.website ?? "",
    useCaseSummary: row.use_case_summary ?? "",
    contactFirstName: row.contact_first_name ?? "",
    contactLastName: row.contact_last_name ?? "",
    contactEmail: row.contact_email ?? "",
    contactPhone: row.contact_phone ?? "",
  };

  if (row.status === "pending" && row.twilio_verification_sid) {
    try {
      const live = await getTollFreeVerificationStatus(row.twilio_verification_sid);
      if (live.status !== "pending") {
        await supabase
          .from("toll_free_verifications")
          .update({ status: live.status, rejection_reason: live.rejectionReason })
          .eq("phone_connection_id", phoneConnectionId)
          .eq("business_id", membership.businessId);
        return {
          status: live.status,
          rejectionReason: live.rejectionReason,
          submittedAt: row.submitted_at,
          evidence: rowEvidence,
          prefill,
        };
      }
    } catch (err) {
      console.error("[getVerificationStatus] Twilio status check failed:", err);
      // Fall through to the last-known status rather than failing the page.
    }
  }

  return {
    status: row.status as TollFreeVerificationView["status"],
    rejectionReason: row.rejection_reason,
    submittedAt: row.submitted_at,
    evidence: rowEvidence,
    prefill,
  };
}

export type SubmitVerificationInput = {
  businessName: string;
  businessStreetAddress: string;
  businessCity: string;
  businessStateRegion: string;
  businessPostalCode: string;
  website: string;
  useCaseSummary: string;
  contactFirstName: string;
  contactLastName: string;
  contactEmail: string;
  contactPhone: string;
};

export async function submitVerification(
  phoneConnectionId: string,
  input: SubmitVerificationInput,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can submit SMS verification." };
  }

  for (const [key, value] of Object.entries(input)) {
    if (!value || !value.trim()) {
      return { error: `Missing required field: ${key}.` };
    }
  }

  const supabase = await createClient();
  const { data: connection } = await supabase
    .from("phone_connections")
    .select("id, twilio_phone_number_sid, number_type, status")
    .eq("id", phoneConnectionId)
    .eq("business_id", membership.businessId)
    .maybeSingle();

  if (!connection) return { error: "That number wasn't found." };
  if (connection.number_type !== "tollfree") {
    return { error: "SMS verification through Ringly is only available for toll-free numbers." };
  }
  if (connection.status !== "connected" || !connection.twilio_phone_number_sid) {
    return { error: "This number isn't fully connected yet." };
  }

  const { data: existing } = await supabase
    .from("toll_free_verifications")
    .select("id, status")
    .eq("phone_connection_id", phoneConnectionId)
    .maybeSingle();

  if (existing?.status === "pending") {
    return { error: "A verification is already pending review for this number — wait for Twilio's decision before submitting again." };
  }
  if (existing?.status === "approved") {
    return { error: "This number is already approved for SMS." };
  }

  let result;
  try {
    result = await submitTollFreeVerification({
      tollFreePhoneNumberSid: connection.twilio_phone_number_sid,
      businessName: input.businessName,
      businessStreetAddress: input.businessStreetAddress,
      businessCity: input.businessCity,
      businessStateRegion: input.businessStateRegion,
      businessPostalCode: input.businessPostalCode,
      businessCountry: "US",
      website: input.website,
      useCaseSummary: input.useCaseSummary,
      contactFirstName: input.contactFirstName,
      contactLastName: input.contactLastName,
      contactEmail: input.contactEmail,
      contactPhone: input.contactPhone,
      notificationEmail: input.contactEmail,
    });
  } catch (err) {
    console.error("[submitVerification] Twilio submission failed:", err);
    return { error: "Twilio couldn't accept this submission. Check your details and try again." };
  }

  const row = {
    business_id: membership.businessId,
    phone_connection_id: phoneConnectionId,
    twilio_verification_sid: result.sid,
    status: result.status,
    rejection_reason: result.rejectionReason,
    business_name: input.businessName,
    business_street_address: input.businessStreetAddress,
    business_city: input.businessCity,
    business_state_region: input.businessStateRegion,
    business_postal_code: input.businessPostalCode,
    business_country: "US",
    website: input.website,
    use_case_summary: input.useCaseSummary,
    contact_first_name: input.contactFirstName,
    contact_last_name: input.contactLastName,
    contact_email: input.contactEmail,
    contact_phone: input.contactPhone,
    notification_email: input.contactEmail,
    submitted_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...(() => {
      const evidence = getConsentEvidence(input.businessName);
      return {
        privacy_policy_url: evidence.privacyPolicyUrl,
        terms_url: evidence.termsUrl,
        consent_wording_snapshot: evidence.consentWordingSnapshot,
      };
    })(),
  };

  const { error } = existing
    ? await supabase.from("toll_free_verifications").update(row).eq("id", existing.id)
    : await supabase.from("toll_free_verifications").insert(row);

  if (error) {
    console.error("[submitVerification] db write failed:", error);
    return {
      error:
        "Submitted to Twilio (verification SID " +
        result.sid +
        "), but saving it here failed — contact support rather than submitting again.",
    };
  }

  revalidatePath("/integrations");
  return undefined;
}
