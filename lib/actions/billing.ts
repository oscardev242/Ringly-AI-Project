"use server";

import { revalidatePath } from "next/cache";
import type Stripe from "stripe";
import { stripe, getPriceId, planIdForPrice } from "@/lib/stripe";
import { PLANS, isPaidPlanId, type PaidPlanId, type PlanId } from "@/lib/plans";
import { getPendingSignup } from "@/lib/pending-signup";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { releasePhoneNumber } from "@/lib/twilio";
import { deleteAgent, deleteRetellLlm } from "@/lib/retell";
import { getEntitlementsForPlan, type PlanEntitlements } from "@/lib/entitlements";

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

// Creates a Stripe Checkout session for a just-created (but not yet
// provisioned) Supabase Auth user. The Price id always comes from env,
// looked up server-side from the validated planId — never trust a
// client-submitted price or amount.
export async function createCheckoutSessionForUser(
  userId: string,
  email: string,
  planId: PaidPlanId,
): Promise<{ url: string } | { error: string }> {
  let priceId: string;
  try {
    priceId = getPriceId(planId);
  } catch (e) {
    console.error("[createCheckoutSessionForUser]", e);
    return { error: (e as Error).message };
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: userId,
      customer_email: email,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl()}/signup/activating?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl()}/signup/canceled?plan=${planId}`,
      metadata: { plan_id: planId, user_id: userId },
      subscription_data: {
        metadata: { plan_id: planId, user_id: userId },
      },
    });

    if (!session.url) {
      return { error: "Stripe didn't return a checkout URL. Please try again." };
    }
    return { url: session.url };
  } catch (e) {
    console.error("[createCheckoutSessionForUser] Stripe error:", e);
    return { error: "Couldn't start checkout. Please try again." };
  }
}

// Used by the "checkout was canceled" retry button and by the activating
// page if it ever lands without a completed session — re-derives everything
// from the still-stored pending signup rather than trusting any client input.
export async function retryCheckoutForUser(
  userId: string,
  email: string,
): Promise<{ url: string } | { error: string }> {
  const pending = await getPendingSignup(userId);
  if (!pending) {
    return { error: "Your signup details have expired. Please start again from pricing." };
  }
  if (!isPaidPlanId(pending.planId)) {
    return { error: "This plan is arranged with our sales team, not through checkout." };
  }
  return createCheckoutSessionForUser(userId, email, pending.planId);
}

// Polled by the activating page: true once the Stripe webhook has finished
// provisioning the business for this user.
export async function isBusinessProvisioned(userId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("business_members")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  return Boolean(data);
}

// Session-derived versions for client components to call directly — the
// user id always comes from their own cookie-backed session, never from
// anything the client passes in.
export async function checkMyProvisioning(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return false;
  return isBusinessProvisioned(data.user.id);
}

export async function retryMyCheckout(): Promise<{ url: string } | { error: string }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return { error: "Please sign in again to resume checkout." };
  }
  return retryCheckoutForUser(data.user.id, data.user.email ?? "");
}

// ---------- Plan & Billing dashboard ----------

// Stripe moved current_period_start/end from the Subscription object onto
// each SubscriptionItem in newer API versions — read from the item first,
// falling back to the (possibly absent) top-level field for older shapes.
function periodBoundsOf(sub: Stripe.Subscription): { start: number | null; end: number | null } {
  const item = sub.items.data[0] as (Stripe.SubscriptionItem & { current_period_start?: number; current_period_end?: number }) | undefined;
  const legacy = sub as unknown as { current_period_start?: number; current_period_end?: number };
  return {
    start: item?.current_period_start ?? legacy.current_period_start ?? null,
    end: item?.current_period_end ?? legacy.current_period_end ?? null,
  };
}

export type BillingOverview = {
  isOwner: boolean;
  businessName: string;
  planId: PlanId;
  isFree: boolean;
  subscriptionStatus: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  hasPaymentMethod: boolean;
  usageMinutes: number;
  callsUsed: number;
  calendarConnectionsUsed: number;
  phoneConnectionsUsed: number;
  entitlements: PlanEntitlements;
  availablePlans: typeof PLANS;
};

// Real counts, not cached/displayed totals — same convention as
// lib/plan-limits.ts's own connection checks.
async function connectionCounts(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: ReturnType<typeof createAdminClient>,
  businessId: string,
): Promise<{ calendars: number; phones: number }> {
  const [{ count: calendars }, { count: phones }] = await Promise.all([
    admin
      .from("calendar_connections")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId)
      .neq("status", "disconnected"),
    admin
      .from("phone_connections")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId)
      .in("status", ["connecting", "connected"]),
  ]);
  return { calendars: calendars ?? 0, phones: phones ?? 0 };
}

function monthStartIso(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

// Everything the Plan & Billing page needs, scoped to the signed-in user's
// own business (via getCurrentMembership — never a client-supplied id) and
// read live from Stripe + Supabase. No mock data: subscription state comes
// straight from Stripe (paid plans) or the business row (Free), usage
// straight from the real `calls` table.
export async function getBillingOverview(): Promise<BillingOverview | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const admin = createAdminClient();
  const { data: business, error } = await admin
    .from("businesses")
    .select("plan_id, stripe_subscription_id")
    .eq("id", membership.businessId)
    .maybeSingle();

  if (error || !business) {
    console.error("[getBillingOverview] business lookup failed:", error);
    return { error: "Couldn't load billing details." };
  }

  // Free is a real standalone tier with no Stripe subscription at all —
  // read usage straight from Supabase instead of erroring out.
  if (!business.stripe_subscription_id) {
    const periodStart = monthStartIso();
    const { data: calls, error: callsError } = await admin
      .from("calls")
      .select("duration_seconds")
      .eq("business_id", membership.businessId)
      .eq("is_demo", false)
      .gte("created_at", periodStart);
    if (callsError) {
      console.error("[getBillingOverview] calls query failed:", callsError);
    }
    const totalSeconds = (calls ?? []).reduce((sum, c) => sum + (c.duration_seconds ?? 0), 0);
    const connections = await connectionCounts(admin, membership.businessId);

    return {
      isOwner: membership.role === "owner",
      businessName: membership.businessName,
      planId: "free",
      isFree: true,
      subscriptionStatus: "active",
      cancelAtPeriodEnd: false,
      currentPeriodStart: periodStart,
      currentPeriodEnd: null,
      hasPaymentMethod: false,
      usageMinutes: Math.round(totalSeconds / 60),
      callsUsed: (calls ?? []).length,
      calendarConnectionsUsed: connections.calendars,
      phoneConnectionsUsed: connections.phones,
      entitlements: getEntitlementsForPlan("free"),
      availablePlans: PLANS.filter((p) => isPaidPlanId(p.id)),
    };
  }

  let sub: Stripe.Subscription;
  try {
    sub = await stripe.subscriptions.retrieve(business.stripe_subscription_id, {
      expand: ["default_payment_method"],
    });
  } catch (err) {
    console.error("[getBillingOverview] Stripe subscription fetch failed:", err);
    return { error: "Couldn't load your subscription from Stripe." };
  }

  // Trust the subscription's actual price over the stored plan_id — this
  // stays correct even if a change made via the Customer Portal or directly
  // in the Stripe Dashboard hasn't been synced back by the webhook yet.
  const priceId = sub.items.data[0]?.price.id;
  const livePlanId = priceId ? planIdForPrice(priceId) : null;
  const planId: PaidPlanId = livePlanId ?? (isPaidPlanId(business.plan_id as PlanId) ? (business.plan_id as PaidPlanId) : "growth");

  const { start, end } = periodBoundsOf(sub);
  const currentPeriodStart = start ? new Date(start * 1000).toISOString() : null;
  const currentPeriodEnd = end ? new Date(end * 1000).toISOString() : null;

  // Usage: real call-minutes in the current billing period, from the real
  // calls table — "messages" in the plan copy means call-minutes, texts or
  // emails, but call-minutes are the only one of those metered today.
  const periodStart = currentPeriodStart ?? monthStartIso();
  const { data: calls, error: callsError } = await admin
    .from("calls")
    .select("duration_seconds")
    .eq("business_id", membership.businessId)
    .eq("is_demo", false)
    .gte("created_at", periodStart);
  if (callsError) {
    console.error("[getBillingOverview] calls query failed:", callsError);
  }
  const totalSeconds = (calls ?? []).reduce((sum, c) => sum + (c.duration_seconds ?? 0), 0);
  const usageMinutes = Math.round(totalSeconds / 60);
  const connections = await connectionCounts(admin, membership.businessId);

  return {
    isOwner: membership.role === "owner",
    businessName: membership.businessName,
    planId,
    isFree: false,
    subscriptionStatus: sub.status,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    currentPeriodStart,
    currentPeriodEnd,
    hasPaymentMethod: Boolean(sub.default_payment_method),
    usageMinutes,
    callsUsed: (calls ?? []).length,
    calendarConnectionsUsed: connections.calendars,
    phoneConnectionsUsed: connections.phones,
    entitlements: getEntitlementsForPlan(planId),
    availablePlans: PLANS.filter((p) => isPaidPlanId(p.id)),
  };
}

// Looks up the business's own subscription id server-side — never accepts
// one from the client — so every action below can't be pointed at another
// tenant's subscription.
async function requireOwnerAndSubscription(): Promise<
  { error: string } | { businessId: string; subscriptionId: string }
> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can manage billing." };
  }

  const admin = createAdminClient();
  const { data: business } = await admin
    .from("businesses")
    .select("stripe_subscription_id")
    .eq("id", membership.businessId)
    .maybeSingle();
  if (!business?.stripe_subscription_id) {
    return { error: "No active subscription found." };
  }
  return { businessId: membership.businessId, subscriptionId: business.stripe_subscription_id };
}

export async function changePlan(newPlanId: PaidPlanId): Promise<{ error: string } | { success: true }> {
  const ctx = await requireOwnerAndSubscription();
  if ("error" in ctx) return ctx;

  let newPriceId: string;
  try {
    newPriceId = getPriceId(newPlanId);
  } catch (e) {
    console.error("[changePlan]", e);
    return { error: (e as Error).message };
  }

  try {
    const sub = await stripe.subscriptions.retrieve(ctx.subscriptionId);
    const itemId = sub.items.data[0]?.id;
    if (!itemId) return { error: "Couldn't find your subscription item." };
    if (sub.items.data[0]?.price.id === newPriceId) {
      return { error: "You're already on this plan." };
    }

    await stripe.subscriptions.update(ctx.subscriptionId, {
      items: [{ id: itemId, price: newPriceId }],
      proration_behavior: "create_prorations",
    });
  } catch (err) {
    console.error("[changePlan] Stripe update failed:", err);
    return { error: "Couldn't change your plan. Please try again." };
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("businesses")
    .update({ plan_id: newPlanId })
    .eq("id", ctx.businessId);
  if (error) {
    console.error("[changePlan] plan_id update failed:", error);
  }

  revalidatePath("/billing");
  return { success: true };
}

export async function cancelSubscription(): Promise<
  { error: string } | { success: true; effectiveDate: string }
> {
  const ctx = await requireOwnerAndSubscription();
  if ("error" in ctx) return ctx;

  try {
    const sub = await stripe.subscriptions.update(ctx.subscriptionId, {
      cancel_at_period_end: true,
    });
    const { end } = periodBoundsOf(sub);
    revalidatePath("/billing");
    return {
      success: true,
      effectiveDate: end ? new Date(end * 1000).toISOString() : new Date().toISOString(),
    };
  } catch (err) {
    console.error("[cancelSubscription] Stripe update failed:", err);
    return { error: "Couldn't cancel your subscription. Please try again." };
  }
}

export async function resumeSubscription(): Promise<{ error: string } | { success: true }> {
  const ctx = await requireOwnerAndSubscription();
  if ("error" in ctx) return ctx;

  try {
    await stripe.subscriptions.update(ctx.subscriptionId, { cancel_at_period_end: false });
  } catch (err) {
    console.error("[resumeSubscription] Stripe update failed:", err);
    return { error: "Couldn't resume your subscription. Please try again." };
  }

  revalidatePath("/billing");
  return { success: true };
}

// Upgrades an existing Free-tier business to a paid plan. Unlike
// createCheckoutSessionForUser (used at signup, before any business
// exists), this is scoped to the signed-in owner's *existing* business —
// the checkout session carries business_id in its metadata so the webhook
// can tell this apart from a brand-new plan-first signup and update the
// existing business row instead of provisioning a new one.
export async function createUpgradeCheckoutSession(
  planId: PaidPlanId,
): Promise<{ url: string } | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can change the plan." };
  }

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const email = userData.user?.email;
  if (!email) return { error: "Please sign in again to upgrade." };

  let priceId: string;
  try {
    priceId = getPriceId(planId);
  } catch (e) {
    console.error("[createUpgradeCheckoutSession]", e);
    return { error: (e as Error).message };
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: email,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl()}/billing?upgraded=true`,
      cancel_url: `${appUrl()}/billing?upgrade_canceled=true`,
      metadata: { plan_id: planId, business_id: membership.businessId },
      subscription_data: {
        metadata: { plan_id: planId, business_id: membership.businessId },
      },
    });

    if (!session.url) {
      return { error: "Stripe didn't return a checkout URL. Please try again." };
    }
    return { url: session.url };
  } catch (e) {
    console.error("[createUpgradeCheckoutSession] Stripe error:", e);
    return { error: "Couldn't start checkout. Please try again." };
  }
}

export async function createBillingPortalSession(): Promise<{ url: string } | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can manage billing." };
  }

  const admin = createAdminClient();
  const { data: business } = await admin
    .from("businesses")
    .select("stripe_customer_id")
    .eq("id", membership.businessId)
    .maybeSingle();
  if (!business?.stripe_customer_id) {
    return { error: "No billing account found." };
  }

  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: business.stripe_customer_id,
      return_url: `${appUrl()}/billing`,
    });
    return { url: session.url };
  } catch (err) {
    console.error("[createBillingPortalSession] Stripe error:", err);
    return { error: "Couldn't open the billing portal. Please try again." };
  }
}

// Permanently deletes the business and everything scoped to it, plus the
// owner's own Supabase Auth account. Requires typing the business name
// exactly, as a confirmation step strong enough to not fire by accident.
export async function deleteBusinessAccount(
  confirmationText: string,
): Promise<{ error: string } | { success: true }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can delete this account." };
  }
  if (confirmationText.trim() !== membership.businessName.trim()) {
    return { error: "Type your business name exactly to confirm." };
  }

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return { error: "Not signed in." };

  const admin = createAdminClient();
  const [{ data: business }, { data: phoneConnection }, { data: retellAgent }] = await Promise.all([
    admin
      .from("businesses")
      .select("stripe_subscription_id")
      .eq("id", membership.businessId)
      .maybeSingle(),
    admin
      .from("phone_connections")
      .select("twilio_phone_number_sid")
      .eq("business_id", membership.businessId)
      .maybeSingle(),
    admin
      .from("retell_agents")
      .select("retell_agent_id, retell_llm_id")
      .eq("business_id", membership.businessId)
      .maybeSingle(),
  ]);

  if (business?.stripe_subscription_id) {
    try {
      await stripe.subscriptions.cancel(business.stripe_subscription_id);
    } catch (err) {
      // Don't block deletion on this — the business is going away either
      // way, and this fails harmlessly if it's already canceled.
      console.error("[deleteBusinessAccount] Stripe cancel failed:", err);
    }
  }

  if (phoneConnection?.twilio_phone_number_sid) {
    try {
      await releasePhoneNumber(phoneConnection.twilio_phone_number_sid);
    } catch (err) {
      console.error("[deleteBusinessAccount] Twilio release failed:", err);
    }
  }

  if (retellAgent?.retell_agent_id) {
    try {
      await deleteAgent(retellAgent.retell_agent_id);
    } catch (err) {
      console.error("[deleteBusinessAccount] Retell agent delete failed:", err);
    }
  }
  if (retellAgent?.retell_llm_id) {
    try {
      await deleteRetellLlm(retellAgent.retell_llm_id);
    } catch (err) {
      console.error("[deleteBusinessAccount] Retell LLM delete failed:", err);
    }
  }

  // Deletes the business row, which cascades to business_members, calls,
  // appointments, phone_connections, retell_agents, customers,
  // business_knowledge, notifications, notification_preferences,
  // technicians and audit_log (all `on delete cascade` — see migrations).
  const { error: deleteError } = await admin
    .from("businesses")
    .delete()
    .eq("id", membership.businessId);
  if (deleteError) {
    console.error("[deleteBusinessAccount] business delete failed:", deleteError);
    return { error: "Couldn't delete the business. Please try again or contact support." };
  }

  const { error: authDeleteError } = await admin.auth.admin.deleteUser(userId);
  if (authDeleteError) {
    // The business is already gone at this point — the account can no
    // longer reach any dashboard regardless, so this is logged, not
    // reported as a failure to the owner.
    console.error("[deleteBusinessAccount] auth user delete failed:", authDeleteError);
  }

  return { success: true };
}
