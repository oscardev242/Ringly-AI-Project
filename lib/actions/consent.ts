"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getConsentHistory as getConsentHistoryCore, type ConsentRow } from "@/lib/sms-consent";

export type CustomerConsentSummary = {
  smsOptOut: boolean;
  transactional: ConsentRow | null;
  marketing: ConsentRow | null;
  history: ConsentRow[];
};

// Read-only — owners and staff can view a customer's SMS consent status
// and history, but nothing in this file lets them grant or revoke consent
// directly (see lib/sms-consent.ts and 0017's RLS policies for why).
export async function getCustomerConsent(
  customerId: string,
): Promise<CustomerConsentSummary | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from("customers")
    .select("sms_opt_out")
    .eq("id", customerId)
    .eq("business_id", membership.businessId)
    .maybeSingle();

  if (!customer) return { error: "Customer not found." };

  const history = await getConsentHistoryCore(supabase, {
    businessId: membership.businessId,
    customerId,
  });

  return {
    smsOptOut: customer.sms_opt_out ?? false,
    transactional: history.find((h) => h.consentType === "transactional" && h.status === "granted") ?? null,
    marketing: history.find((h) => h.consentType === "marketing" && h.status === "granted") ?? null,
    history,
  };
}
