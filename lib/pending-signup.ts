import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PlanId } from "@/lib/plans";

export type PendingSignup = {
  businessName: string;
  businessType: string;
  phone: string | null;
  website: string | null;
  callMode: string;
  openDays: boolean[];
  opensAt: string;
  closesAt: string;
  planId: PlanId;
};

// Activates this email's invited-staff membership, if one is pending, and
// reports whether it did — callers use this to skip the paid-plan/Stripe
// path entirely for staff joining a business someone else already pays for.
export async function activateInviteIfPending(
  email: string,
  userId: string,
): Promise<boolean> {
  const admin = createAdminClient();
  const { data: pendingInvite } = await admin
    .from("business_members")
    .select("id")
    .eq("invited_email", email)
    .eq("status", "invited")
    .maybeSingle();

  if (!pendingInvite) return false;

  await admin
    .from("business_members")
    .update({ user_id: userId, status: "active" })
    .eq("id", pendingInvite.id);
  return true;
}

// Stores the signup payload server-side (not just the short-lived cookie),
// since the Stripe webhook that eventually provisions the business has no
// cookie access — it only has the Supabase Auth user id.
export async function storePendingSignup(userId: string, pending: PendingSignup) {
  const admin = createAdminClient();
  const { error } = await admin
    .from("pending_signups")
    .upsert({ user_id: userId, payload: pending });
  if (error) {
    console.error("[storePendingSignup] upsert failed:", error);
    throw new Error("Couldn't save your signup details. Please try again.");
  }
}

export async function getPendingSignup(userId: string): Promise<PendingSignup | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("pending_signups")
    .select("payload")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[getPendingSignup] query failed:", error);
    throw new Error("Couldn't load your signup details.");
  }
  return (data?.payload as PendingSignup | undefined) ?? null;
}

export async function deletePendingSignup(userId: string) {
  const admin = createAdminClient();
  const { error } = await admin.from("pending_signups").delete().eq("user_id", userId);
  if (error) {
    console.error("[deletePendingSignup] delete failed:", error);
  }
}

// Provisions a brand-new business for userId once Stripe confirms payment
// (paid plans), or immediately at signup with no stripeIds at all (Free —
// there's no payment to wait for). Runs with the service-role client — a
// webhook has no user session, so this calls the explicit-owner RPC variant
// rather than create_business_with_owner.
export async function provisionBusinessForUser(
  userId: string,
  pending: PendingSignup,
  stripeIds?: { customerId: string; subscriptionId: string },
): Promise<{ error: string } | { businessId: string }> {
  const admin = createAdminClient();

  // Idempotency: Stripe can redeliver the same webhook event more than
  // once — don't create a second business for a user who already has one.
  const { data: existingMembership } = await admin
    .from("business_members")
    .select("business_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (existingMembership) return { businessId: existingMembership.business_id };

  const { data: newBusinessId, error } = await admin.rpc(
    "create_business_with_owner_for_user",
    {
      owner_user_id: userId,
      business_name: pending.businessName,
      business_type_in: pending.businessType,
      phone_in: pending.phone,
      website_in: pending.website,
      call_mode_in: pending.callMode,
      open_days_in: pending.openDays,
      opens_at_in: pending.opensAt,
      closes_at_in: pending.closesAt,
      plan_id_in: pending.planId,
      stripe_customer_id_in: stripeIds?.customerId ?? null,
      stripe_subscription_id_in: stripeIds?.subscriptionId ?? null,
    },
  );

  if (error || !newBusinessId) {
    console.error("[provisionBusinessForUser] create_business_with_owner_for_user RPC error:", {
      code: error?.code,
      message: error?.message,
      hint: error?.hint,
    });
    return { error: "Failed to provision business after payment." };
  }

  await deletePendingSignup(userId);
  return { businessId: newBusinessId as string };
}
