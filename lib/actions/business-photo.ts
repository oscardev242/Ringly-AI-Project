"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";

export type ActionState = { error: string } | { success: true } | undefined;

// The actual file upload happens client-side (the browser's own Supabase
// session uploads straight to Storage, governed by the "owners can upload/
// replace/remove their business photo" policies in
// 0023_team_permissions_and_photo.sql) — this just records the resulting
// object path against the business, and is itself owner-gated both by RLS
// ("owners can update their business") and this explicit check.
export async function setBusinessPhoto(path: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can change the business photo." };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("businesses")
    .select("photo_path")
    .eq("id", membership.businessId)
    .maybeSingle();

  const { error } = await supabase
    .from("businesses")
    .update({ photo_path: path })
    .eq("id", membership.businessId);

  if (error) {
    return { error: "Couldn't save the photo. Please try again." };
  }

  if (existing?.photo_path && existing.photo_path !== path) {
    await supabase.storage.from("business-photos").remove([existing.photo_path]);
  }

  revalidatePath("/", "layout");
  return { success: true };
}

export async function removeBusinessPhoto(): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can change the business photo." };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("businesses")
    .select("photo_path")
    .eq("id", membership.businessId)
    .maybeSingle();

  const { error } = await supabase
    .from("businesses")
    .update({ photo_path: null })
    .eq("id", membership.businessId);

  if (error) {
    return { error: "Couldn't remove the photo. Please try again." };
  }

  if (existing?.photo_path) {
    await supabase.storage.from("business-photos").remove([existing.photo_path]);
  }

  revalidatePath("/", "layout");
  return { success: true };
}
