import type { SupabaseClient } from "@supabase/supabase-js";

export type ResolvedRetellCall = {
  businessId: string;
  // The caller's own number, when this is a real phone call — a fallback
  // identity for tools that don't themselves get given a phone number (the
  // caller obviously doesn't repeat their own number back to the AI).
  callerPhoneFallback: string | null;
};

// Shared by every Retell custom-function webhook
// (app/api/webhooks/retell/book-appointment, .../save-caller-details): there
// is no Supabase session for a Retell→Ringly webhook call, so business
// identity has to come from Retell's own call payload instead. A real phone
// call already has a `calls` row — inserted before Retell ever dials, see
// app/api/webhooks/twilio/voice/route.ts — so look there first. A web test
// call ("Hear a call" in the dashboard) has no such row, so fall back to the
// agent itself.
export async function resolveBusinessFromRetellCall(
  supabase: SupabaseClient,
  call: { call_id?: string; agent_id?: string },
): Promise<ResolvedRetellCall | null> {
  if (call.call_id) {
    const { data: callRow } = await supabase
      .from("calls")
      .select("business_id, from_number")
      .eq("retell_call_id", call.call_id)
      .maybeSingle();
    if (callRow) {
      return { businessId: callRow.business_id, callerPhoneFallback: callRow.from_number };
    }
  }
  if (call.agent_id) {
    const { data: agentRow } = await supabase
      .from("retell_agents")
      .select("business_id")
      .eq("retell_agent_id", call.agent_id)
      .maybeSingle();
    if (agentRow) return { businessId: agentRow.business_id, callerPhoneFallback: null };
  }
  return null;
}
