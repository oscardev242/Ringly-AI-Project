"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { releasePhoneNumber } from "@/lib/twilio";

type ActionState = { error: string } | undefined;

export type BusinessPhoneConnection = {
  id: string;
  phoneNumber: string | null;
  status: string;
  numberType: string;
  lastError: string | null;
  retellAgentRowId: string | null;
  assignedAgentName: string | null;
  createdAt: string;
};

// Every phone_connections row for this business, each carrying the name of
// whichever retell_agents row it's explicitly assigned to (if any) — the
// per-number assignment the Twilio voice webhook already reads
// (phone_connections.retell_agent_id), now exposed so it can be set from the
// dashboard instead of only inferred from "the business's one agent."
export async function listBusinessPhoneConnections(): Promise<BusinessPhoneConnection[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("phone_connections")
    .select("id, phone_number, status, number_type, last_error, retell_agent_id, created_at, retell_agents(name)")
    .eq("business_id", membership.businessId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[listBusinessPhoneConnections] query failed:", error);
    return { error: "Couldn't load your phone numbers." };
  }

  return (data ?? []).map((r) => {
    const agentRow = Array.isArray(r.retell_agents) ? r.retell_agents[0] : r.retell_agents;
    return {
      id: r.id,
      phoneNumber: r.phone_number,
      status: r.status,
      numberType: r.number_type,
      lastError: r.last_error,
      retellAgentRowId: r.retell_agent_id,
      assignedAgentName: (agentRow as { name: string | null } | null)?.name ?? null,
      createdAt: r.created_at,
    };
  });
}

// Lets an owner point a specific number at a specific agent (or clear the
// assignment, agentRowId: null, falling back to the webhook's
// most-recently-assigned-agent default). Both ids are checked against this
// business — RLS already scopes the updates/selects to it, but a caller
// could otherwise pass another business's agent row id and have the update
// simply match zero rows silently; checking explicitly gives a real error
// instead of a silent no-op.
export async function assignAgentToNumber(
  phoneConnectionId: string,
  agentRowId: string | null,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can assign an agent to a number." };
  }

  const supabase = await createClient();

  if (agentRowId) {
    const { data: agent } = await supabase
      .from("retell_agents")
      .select("id")
      .eq("id", agentRowId)
      .eq("business_id", membership.businessId)
      .maybeSingle();
    if (!agent) return { error: "That agent wasn't found." };
  }

  const { error } = await supabase
    .from("phone_connections")
    .update({ retell_agent_id: agentRowId })
    .eq("id", phoneConnectionId)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[assignAgentToNumber] update failed:", error);
    return { error: "Couldn't update that number's assignment." };
  }

  revalidatePath("/integrations");
  return undefined;
}

// Releases the number from Twilio (stops the monthly charge for it) and
// removes its row — the per-number equivalent of disconnectRetellAgent.
export async function disconnectPhoneConnection(phoneConnectionId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can remove a phone number." };
  }

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("phone_connections")
    .select("id, twilio_phone_number_sid")
    .eq("id", phoneConnectionId)
    .eq("business_id", membership.businessId)
    .maybeSingle();
  if (!row) return { error: "Number not found." };

  try {
    if (row.twilio_phone_number_sid) await releasePhoneNumber(row.twilio_phone_number_sid);
  } catch (err) {
    console.error("[disconnectPhoneConnection] Twilio release failed:", err);
    // Same reasoning as disconnectRetellAgent: don't trap the user with a
    // row they can't remove just because the remote release failed.
  }

  const { error } = await supabase.from("phone_connections").delete().eq("id", row.id);
  if (error) {
    console.error("[disconnectPhoneConnection] db delete failed:", error);
    return { error: "Couldn't remove this number. Try again." };
  }

  revalidatePath("/integrations");
  return undefined;
}
