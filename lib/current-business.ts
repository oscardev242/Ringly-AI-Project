import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { normalizePermissions, type Permissions } from "@/lib/permissions";

export type CurrentMembership = {
  businessId: string;
  businessName: string;
  businessPhotoUrl: string | null;
  role: "owner" | "staff" | "technician";
  permissions: Permissions;
  firstName: string;
  timezone: string;
  userId: string;
};

// The signed-in user's first active business. Ringly starts single-business
// per user; this is the one place that assumption lives, so supporting a
// business switcher later only means changing this function.
export async function getCurrentMembership(): Promise<CurrentMembership | null> {
  // The Supabase auth client reads the current time internally after we
  // await cookies() below. Under Partial Prefetching, Next.js still flags
  // that synchronous time read during its runtime-prerender pass even
  // though this route is already fully dynamic — io() tells it to exclude
  // everything from here on from that prefetch shell instead of erroring.
  await io();
  const supabase = await createClient();
  let {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    // Right after signIn() sets the session cookie, this revalidation call
    // can momentarily miss it. One short, bounded retry covers that race
    // without masking a genuinely signed-out user.
    await new Promise((resolve) => setTimeout(resolve, 150));
    ({
      data: { user },
    } = await supabase.auth.getUser());
  }
  if (!user) return null;

  const fetchMembership = () =>
    supabase
      .from("business_members")
      .select("business_id, role, permissions, businesses(name, timezone, photo_path)")
      .eq("user_id", user.id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();

  let { data } = await fetchMembership();
  if (!data) {
    // Same bounded-retry reasoning as the getUser() check above: this query
    // can momentarily miss a row that was just created in the same request
    // flow (e.g. a fresh signup's membership insert).
    await new Promise((resolve) => setTimeout(resolve, 150));
    ({ data } = await fetchMembership());
  }

  if (!data) return null;

  const business = Array.isArray(data.businesses) ? data.businesses[0] : data.businesses;
  const photoPath = business?.photo_path ?? null;

  return {
    businessId: data.business_id,
    businessName: business?.name ?? "Your business",
    businessPhotoUrl: photoPath
      ? supabase.storage.from("business-photos").getPublicUrl(photoPath).data.publicUrl
      : null,
    role: data.role,
    permissions:
      data.role === "owner"
        ? normalizePermissions({
            calendar: "manage",
            calendar_connections: "manage",
            phone_numbers: "manage",
            customers_calls: "manage",
            business_knowledge: "manage",
            automations: "manage",
            reports: "manage",
          })
        : normalizePermissions(data.permissions),
    firstName: user.user_metadata?.first_name ?? "there",
    timezone: business?.timezone ?? "UTC",
    userId: user.id,
  };
}
