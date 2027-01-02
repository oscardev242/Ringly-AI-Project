"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import type { ActionState } from "@/lib/actions/team";

export async function updateBusinessProfile(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can change business settings." };
  }

  const name = String(formData.get("name") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const website = String(formData.get("website") || "").trim();
  const opensAt = String(formData.get("opens_at") || "").trim();
  const closesAt = String(formData.get("closes_at") || "").trim();
  const timezone = String(formData.get("timezone") || "").trim();

  if (!name) return { error: "Enter a business name." };

  const supabase = await createClient();
  // RLS enforces the owner-only check above too — this app-layer check is
  // defense in depth, not the only gate.
  const { error } = await supabase
    .from("businesses")
    .update({
      name,
      phone: phone || null,
      website: website || null,
      opens_at: opensAt || undefined,
      closes_at: closesAt || undefined,
      timezone: timezone || undefined,
    })
    .eq("id", membership.businessId);

  if (error) {
    return { error: "Couldn't save those changes. Please try again." };
  }

  revalidatePath("/settings");
  return { success: true };
}
