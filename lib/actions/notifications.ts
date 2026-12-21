"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import {
  ALERT_TYPES,
  defaultNotificationPrefs,
  type NotificationPrefs,
  type NotificationRow,
  type NotificationType,
} from "@/lib/notification-types";

export type ActionState = { error: string } | { success: true } | undefined;
// Re-exporting types is fine (types are erased at compile time, so they
// don't count as runtime exports) — but ALERT_TYPES is a real value, so
// callers import it from lib/notification-types directly instead.
export type { NotificationType, NotificationRow, Channel, NotificationPrefs } from "@/lib/notification-types";

export async function getNotifications(
  limit = 50,
): Promise<NotificationRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, title, body, read_at, created_at")
    .eq("business_id", membership.businessId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[getNotifications] query failed:", error);
    return { error: "Couldn't load notifications." };
  }

  return (data ?? []).map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    readAt: n.read_at,
    createdAt: n.created_at,
  }));
}

export async function markNotificationRead(notificationId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[markNotificationRead] update failed:", error);
    return { error: "Couldn't update this notification." };
  }

  revalidatePath("/notifications");
  return { success: true };
}

// Callable from other server actions (e.g. once call/booking events are
// wired up to raise notifications) as well as directly. Not currently
// called from anywhere automatically — see the migration note on
// `notifications`: no webhook or call/booking flow creates these yet.
export async function createNotification(
  type: NotificationType,
  title: string,
  body?: string,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner" && membership.role !== "staff") {
    return { error: "Only staff or the owner can create notifications." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("notifications").insert({
    business_id: membership.businessId,
    type,
    title,
    body: body ?? null,
  });

  if (error) {
    console.error("[createNotification] insert failed:", error);
    return { error: "Couldn't create this notification." };
  }

  revalidatePath("/notifications");
  return { success: true };
}

export async function getNotificationPreferences(): Promise<
  NotificationPrefs | { error: string }
> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notification_preferences")
    .select("prefs")
    .eq("business_id", membership.businessId)
    .maybeSingle();

  if (error) {
    console.error("[getNotificationPreferences] query failed:", error);
    return { error: "Couldn't load notification preferences." };
  }

  const saved = (data?.prefs as Partial<NotificationPrefs>) ?? {};
  const merged = defaultNotificationPrefs();
  for (const { key } of ALERT_TYPES) {
    if (saved[key]) merged[key] = { ...merged[key], ...saved[key] };
  }
  return merged;
}

export async function saveNotificationPreferences(
  prefs: NotificationPrefs,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner" && membership.role !== "staff") {
    return { error: "Only staff or the owner can change notification settings." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("notification_preferences").upsert(
    {
      business_id: membership.businessId,
      prefs,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "business_id" },
  );

  if (error) {
    console.error("[saveNotificationPreferences] upsert failed:", error);
    return { error: "Couldn't save your notification settings. Try again." };
  }

  revalidatePath("/notifications");
  return { success: true };
}
