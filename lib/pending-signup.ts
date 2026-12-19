import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

export const PENDING_SIGNUP_COOKIE = "ringly_pending_signup";

export type PendingSignup = {
  businessName: string;
  businessType: string;
  phone: string | null;
  website: string | null;
  callMode: string;
  openDays: boolean[];
  opensAt: string;
  closesAt: string;
  planId: string;
};

type SessionClient = Awaited<ReturnType<typeof createClient>>;

// Runs only once this user has a real session of their own (after sign-in,
// or after they confirm their email in auth/callback) — never right after
// signUp() itself, since an unconfirmed signup has no session yet and would
// otherwise run as whatever account the browser still happens to be signed
// in as. See auth/callback/route.ts and lib/actions/auth.ts.
export async function completeBusinessSetup(
  supabase: SessionClient,
  email: string,
  userId: string,
  pending: PendingSignup,
): Promise<{ error: string } | undefined> {
  const admin = createAdminClient();
  const { data: pendingInvite } = await admin
    .from("business_members")
    .select("id")
    .eq("invited_email", email)
    .eq("status", "invited")
    .maybeSingle();

  if (pendingInvite) {
    await admin
      .from("business_members")
      .update({ user_id: userId, status: "active" })
      .eq("id", pendingInvite.id);
    return undefined;
  }

  const { data: newBusinessId, error: rpcError } = await supabase.rpc(
    "create_business_with_owner",
    {
      business_name: pending.businessName,
      business_type_in: pending.businessType,
      phone_in: pending.phone,
      website_in: pending.website,
      call_mode_in: pending.callMode,
      open_days_in: pending.openDays,
      opens_at_in: pending.opensAt,
      closes_at_in: pending.closesAt,
    },
  );

  if (rpcError) {
    console.error("[completeBusinessSetup] create_business_with_owner RPC error:", {
      code: rpcError.code,
      message: rpcError.message,
      hint: rpcError.hint,
    });
    return { error: "Account created, but setting up your business failed. Contact support." };
  }

  // Plan is a separate update for now (not an RPC param) since it will be
  // superseded by real Stripe-driven plan selection in Phase 5.
  await supabase
    .from("businesses")
    .update({ plan_id: pending.planId })
    .eq("id", newBusinessId);

  return undefined;
}
