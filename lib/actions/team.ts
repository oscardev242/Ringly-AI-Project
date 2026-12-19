"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";

export type ActionState = { error: string } | { success: true } | undefined;

export async function inviteMember(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can invite teammates." };
  }

  const email = String(formData.get("email") || "").trim().toLowerCase();
  const role = String(formData.get("role") || "staff");
  if (!email || !["staff", "technician"].includes(role)) {
    return { error: "Enter a valid email and role." };
  }

  const supabase = await createClient();
  // RLS enforces the owner-only check above too — this app-layer check is
  // defense in depth, not the only gate.
  const { error } = await supabase.from("business_members").insert({
    business_id: membership.businessId,
    invited_email: email,
    role,
    status: "invited",
  });

  if (error) {
    return {
      error: error.code === "23505"
        ? "That person is already a member or already invited."
        : "Couldn't send the invite. Please try again.",
    };
  }

  revalidatePath("/settings/team");
  return { success: true };
}
