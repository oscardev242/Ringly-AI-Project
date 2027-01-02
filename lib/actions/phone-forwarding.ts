"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";

type ActionState = { error: string } | undefined;

export type ForwardingTarget = {
  phoneConnectionId: string;
  phoneNumber: string | null;
  forwardingSourceNumber: string | null;
  forwardingRequestedAt: string | null;
  forwardingVerifiedAt: string | null;
};

export type ForwardingSetup = {
  businessPhone: string | null;
  targets: ForwardingTarget[];
};

// Everything the forwarding panel needs to render: the business's own phone
// number (as a default/suggestion for which number they'd forward), and
// every connected Ringly number that could serve as a forwarding
// destination, each with its own forwarding state.
export async function getForwardingSetup(): Promise<ForwardingSetup | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [{ data: business }, { data: connections }] = await Promise.all([
    supabase.from("businesses").select("phone").eq("id", membership.businessId).maybeSingle(),
    supabase
      .from("phone_connections")
      .select("id, phone_number, forwarding_source_number, forwarding_requested_at, forwarding_verified_at")
      .eq("business_id", membership.businessId)
      .eq("status", "connected")
      .order("created_at", { ascending: true }),
  ]);

  return {
    businessPhone: business?.phone ?? null,
    targets: (connections ?? []).map((c) => ({
      phoneConnectionId: c.id,
      phoneNumber: c.phone_number,
      forwardingSourceNumber: c.forwarding_source_number,
      forwardingRequestedAt: c.forwarding_requested_at,
      forwardingVerifiedAt: c.forwarding_verified_at,
    })),
  };
}

// The business's existing real-world number being forwarded — this is not
// restricted to one country's format the way a Twilio purchase is, so this
// just checks it's a plausible E.164 number in general.
const E164 = /^\+[1-9]\d{7,14}$/;

// Records which existing number the business intends to forward, and marks
// the moment from which a detected inbound call counts as proof it's
// working — anything already in `calls` before this moment could just be a
// normal call to the Ringly number itself, not evidence of forwarding.
export async function startForwardingSetup(
  phoneConnectionId: string,
  sourceNumber: string,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can set up call forwarding." };
  }
  if (!E164.test(sourceNumber)) {
    return { error: "Enter the existing number in international format, e.g. +61412345678." };
  }

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("phone_connections")
    .select("id")
    .eq("id", phoneConnectionId)
    .eq("business_id", membership.businessId)
    .eq("status", "connected")
    .maybeSingle();
  if (!row) return { error: "That Ringly number wasn't found." };

  const { error } = await supabase
    .from("phone_connections")
    .update({
      forwarding_source_number: sourceNumber,
      forwarding_requested_at: new Date().toISOString(),
      forwarding_verified_at: null,
    })
    .eq("id", phoneConnectionId);

  if (error) {
    console.error("[startForwardingSetup] update failed:", error);
    return { error: "Couldn't save your forwarding setup. Try again." };
  }

  revalidatePath("/integrations");
  return undefined;
}

export type ForwardingCheckResult = { verified: boolean };

// The only way this ever reports verified: a real `calls` row exists for
// this phone_connections row, created after forwarding_requested_at. That
// row is only ever written by the live Twilio voice webhook handling an
// actual inbound call (app/api/webhooks/twilio/voice/route.ts) — so this
// never claims forwarding works without a genuine call having come through
// it. No outbound test call is placed by Ringly; the business places the
// call themselves by dialing their own existing number.
export async function checkForwardingVerified(
  phoneConnectionId: string,
): Promise<ForwardingCheckResult | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("phone_connections")
    .select("id, forwarding_requested_at, forwarding_verified_at")
    .eq("id", phoneConnectionId)
    .eq("business_id", membership.businessId)
    .maybeSingle();
  if (!row) return { error: "That number wasn't found." };
  if (row.forwarding_verified_at) return { verified: true };
  if (!row.forwarding_requested_at) {
    return { error: "Start forwarding setup first, then make the test call." };
  }

  const { data: call } = await supabase
    .from("calls")
    .select("id")
    .eq("phone_connection_id", phoneConnectionId)
    .eq("direction", "inbound")
    .eq("is_demo", false)
    .gte("created_at", row.forwarding_requested_at)
    .limit(1)
    .maybeSingle();

  if (!call) return { verified: false };

  const { error } = await supabase
    .from("phone_connections")
    .update({ forwarding_verified_at: new Date().toISOString() })
    .eq("id", phoneConnectionId);
  if (error) {
    console.error("[checkForwardingVerified] update failed:", error);
    return { error: "Found the call, but couldn't save verified status. Try again." };
  }

  revalidatePath("/integrations");
  return { verified: true };
}
