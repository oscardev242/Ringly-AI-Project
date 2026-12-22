import type { SupabaseClient } from "@supabase/supabase-js";

export type ResolvedRetellCall = {
  businessId: string;
  // The caller's own number, when this is a real phone call — a fallback
  // identity for tools that don't themselves get given a phone number (the
  // caller obviously doesn't repeat their own number back to the AI).
  callerPhoneFallback: string | null;
  // true for a "Test your receptionist" web call (lib/actions/phone.ts,
  // startWebCallTest) — every tool-call webhook must check this and skip
  // real external side effects (booking, saving a customer, SMS, alerts)
  // for it. Resolved from the `calls` row's own is_demo column so it can
  // never be spoofed by a caller-supplied argument; if no row is found at
  // all (shouldn't happen now that startWebCallTest always inserts one,
  // but kept as a safety net), this defaults to true — an unidentifiable
  // call is treated as unsafe to act on, not as a real one.
  isDemo: boolean;
};

// Shared by every Retell custom-function webhook
// (app/api/webhooks/retell/book-appointment, .../save-caller-details): there
// is no Supabase session for a Retell→Ringly webhook call, so business
// identity has to come from Retell's own call payload instead. A real phone
// call already has a `calls` row — inserted before Retell ever dials, see
// app/api/webhooks/twilio/voice/route.ts — so look there first. A web test
// call ("Test your receptionist") also gets a `calls` row now (inserted by
// startWebCallTest, is_demo: true), so this only falls back to the agent
// itself if that row is somehow missing.
export async function resolveBusinessFromRetellCall(
  supabase: SupabaseClient,
  call: { call_id?: string; agent_id?: string },
): Promise<ResolvedRetellCall | null> {
  if (call.call_id) {
    const { data: callRow } = await supabase
      .from("calls")
      .select("business_id, from_number, is_demo")
      .eq("retell_call_id", call.call_id)
      .maybeSingle();
    if (callRow) {
      return { businessId: callRow.business_id, callerPhoneFallback: callRow.from_number, isDemo: callRow.is_demo };
    }
  }
  if (call.agent_id) {
    const { data: agentRow } = await supabase
      .from("retell_agents")
      .select("business_id")
      .eq("retell_agent_id", call.agent_id)
      .maybeSingle();
    if (agentRow) return { businessId: agentRow.business_id, callerPhoneFallback: null, isDemo: true };
  }
  return null;
}
