"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { sendContactSalesLeadEmail } from "@/lib/email";
import { CALLS_PER_WEEK_OPTIONS, type CallsPerWeek } from "@/lib/contact-sales-options";

const CALLS_PER_WEEK_VALUES = new Set(CALLS_PER_WEEK_OPTIONS.map(([value]) => value));

export type ContactSalesInput = {
  fullName: string;
  businessName: string;
  phone: string;
  email: string;
  callsPerWeek: string;
  preferredDay: string;
  preferredTime: string;
  notes: string;
};

export type ContactSalesResult =
  | { error: string }
  | {
      success: true;
      fullName: string;
      businessName: string;
      phone: string;
      email: string;
      callsPerWeek: CallsPerWeek;
      preferredDay: string;
      preferredTime: string;
    };

// No account exists at this point — this is a standalone lead form (see
// app/(marketing)/contact-sales), not part of the signup flow. Writes
// straight to Supabase via the admin client (no signed-in user to scope
// this to) and emails the sales team; the row is kept even if the email
// send fails, so no lead is lost to a flaky Resend call.
export async function submitContactSalesLead(
  input: ContactSalesInput,
): Promise<ContactSalesResult> {
  const fullName = input.fullName.trim();
  const businessName = input.businessName.trim();
  const phone = input.phone.trim();
  const email = input.email.trim();
  const notes = input.notes.trim();

  if (!fullName || !businessName || !phone || !email) {
    return { error: "Please fill in your name, business name, phone and email." };
  }
  if (!CALLS_PER_WEEK_VALUES.has(input.callsPerWeek as CallsPerWeek)) {
    return { error: "Please choose roughly how many calls you get a week." };
  }
  if (!input.preferredDay || !input.preferredTime) {
    return { error: "Please pick a day and time for us to call you." };
  }
  const preferredDate = new Date(`${input.preferredDay}T${input.preferredTime}`);
  if (Number.isNaN(preferredDate.getTime())) {
    return { error: "That day and time don't look right. Please check them." };
  }

  const callsPerWeek = input.callsPerWeek as CallsPerWeek;
  const admin = createAdminClient();
  const { error: insertError } = await admin.from("custom_plan_leads").insert({
    full_name: fullName,
    business_name: businessName,
    phone,
    email,
    calls_per_week: callsPerWeek,
    preferred_day: input.preferredDay,
    preferred_time: input.preferredTime,
    notes: notes || null,
  });
  if (insertError) {
    console.error("[submitContactSalesLead] insert failed:", insertError);
    return { error: "Couldn't save your request. Please try again." };
  }

  const sent = await sendContactSalesLeadEmail({
    fullName,
    businessName,
    phone,
    email,
    callsPerWeek,
    preferredDay: input.preferredDay,
    preferredTime: input.preferredTime,
    notes: notes || null,
  });
  if ("error" in sent) {
    // The lead is already saved — logged, not fatal to the user's
    // experience; our team can still follow up from the leads table.
    console.error("[submitContactSalesLead] notification email failed:", sent.error);
  }

  return {
    success: true,
    fullName,
    businessName,
    phone,
    email,
    callsPerWeek,
    preferredDay: input.preferredDay,
    preferredTime: input.preferredTime,
  };
}
