import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe, webhookSecret, planIdForPrice } from "@/lib/stripe";
import { getPendingSignup, provisionBusinessForUser, type PendingSignup } from "@/lib/pending-signup";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPlanId, isPaidPlanId, getPlan, type PaidPlanId } from "@/lib/plans";
import { sendPaymentLinkWelcomeEmail } from "@/lib/email";

function subscriptionStatusFor(status: Stripe.Subscription.Status): string {
  if (status === "active" || status === "trialing") return "active";
  if (status === "past_due" || status === "unpaid") return "past_due";
  return "canceled";
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const body = await request.text();

  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret());
  } catch (err) {
    console.error("[webhooks/stripe] signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Stripe's delivery guarantee is at-least-once, not exactly-once — the
  // same event.id can arrive twice even with no failure on our end. Claim
  // it by inserting into the dedup ledger first; a unique-violation means
  // this event was already processed (or is being processed right now by a
  // concurrent delivery), so skip straight to acking rather than re-running
  // handleEvent, whose branches aren't all safe to run twice (e.g.
  // handlePaymentLinkCheckout creates a brand new account on every call).
  const admin = createAdminClient();
  const { error: claimError } = await admin
    .from("stripe_webhook_events")
    .insert({ id: event.id, type: event.type });
  if (claimError) {
    // A real duplicate — already processed (or being processed right now
    // by a concurrent delivery). Any other failure (e.g. the ledger table
    // itself briefly unreachable) fails open rather than silently dropping
    // a real Stripe event the dedup check couldn't actually confirm.
    if (claimError.code === "23505") {
      return NextResponse.json({ received: true });
    }
    console.error("[webhooks/stripe] failed to claim event for dedup:", claimError);
  }

  try {
    await handleEvent(event);
  } catch (err) {
    // Stripe retries on non-2xx, which would just repeat whatever failed —
    // log it and still ack so the event isn't redelivered forever.
    console.error("[webhooks/stripe] unhandled error processing event:", err);
  }

  return NextResponse.json({ received: true });
}

async function handleEvent(event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.client_reference_id;
      const businessId = session.metadata?.business_id ?? null;
      const planIdRaw = session.metadata?.plan_id ?? "";
      const customerId =
        typeof session.customer === "string" ? session.customer : session.customer?.id;
      const subscriptionId =
        typeof session.subscription === "string"
          ? session.subscription
          : session.subscription?.id;

      if (!isPlanId(planIdRaw) || !isPaidPlanId(planIdRaw) || !customerId || !subscriptionId) {
        console.error("[webhooks/stripe] checkout.session.completed missing/invalid fields", {
          userId,
          businessId,
          planIdRaw,
          customerId,
          subscriptionId,
        });
        break;
      }

      if (businessId) {
        // An existing (Free-tier) business upgrading to a paid plan, not a
        // new plan-first signup — update the existing row instead of
        // provisioning a new business.
        const admin = createAdminClient();
        const { error: upgradeError } = await admin
          .from("businesses")
          .update({
            plan_id: planIdRaw,
            stripe_customer_id: customerId,
            stripe_subscription_id: subscriptionId,
            subscription_status: "active",
          })
          .eq("id", businessId);
        if (upgradeError) {
          console.error("[webhooks/stripe] free-to-paid upgrade failed:", upgradeError);
        }
        break;
      }

      if (userId) {
        // Plan-first signup: the Supabase Auth user and pending_signups row
        // were already created by signUp() before Stripe checkout started.
        const pending = await getPendingSignup(userId);
        if (!pending) {
          // Either already provisioned by an earlier delivery of this same
          // event (fine — provisionBusinessForUser is idempotent too, but
          // there's nothing left to provision from without the payload) or
          // a payload we genuinely never stored. Either way there's nothing
          // actionable here, so just ack the event.
          console.error("[webhooks/stripe] no pending signup found for user", userId);
          break;
        }

        const result = await provisionBusinessForUser(userId, pending, {
          customerId,
          subscriptionId,
        });
        if ("error" in result) {
          console.error("[webhooks/stripe] provisioning failed:", result.error);
        }
        break;
      }

      // No client_reference_id — this session came from a reusable Stripe
      // Payment Link, not our signup form. The customer never created an
      // account; create one now (plus the business) and email them an
      // invite link to set a password and finish setup.
      await handlePaymentLinkCheckout(session, planIdRaw, customerId, subscriptionId);
      break;
    }

    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      const admin = createAdminClient();

      // Keep plan_id in sync with whatever price the subscription actually
      // has — covers a plan change made via the Customer Portal or directly
      // in the Stripe Dashboard, not just our own changePlan() action.
      const priceId = subscription.items.data[0]?.price.id;
      const planId = priceId ? planIdForPrice(priceId) : null;

      const { error } = await admin
        .from("businesses")
        .update({
          subscription_status: subscriptionStatusFor(subscription.status),
          ...(planId ? { plan_id: planId } : {}),
        })
        .eq("stripe_subscription_id", subscription.id);
      if (error) {
        console.error("[webhooks/stripe] failed to update subscription_status:", error);
      }
      break;
    }

    default:
      break;
  }
}

const DEFAULT_OPEN_DAYS = [true, true, true, true, true, false, false];

// Reads the "Business name" custom field a Payment Link collects at
// checkout. Payment Links for Ringly plans are created with this field
// required (see the setup script), so this should normally always be
// present — the fallback only guards against a link created without it.
function businessNameFromCustomFields(session: Stripe.Checkout.Session): string {
  const field = session.custom_fields?.find((f) => f.key === "business_name");
  const value = field?.text?.value?.trim();
  if (!value) {
    console.error("[webhooks/stripe] payment link checkout missing business_name custom field");
  }
  return value || "My business";
}

// A customer who pays via a reusable Stripe Payment Link never goes through
// Ringly's signup form — there's no pre-existing Supabase Auth user or
// pending_signups row to provision from. Create both from scratch using
// sensible defaults, then email an invite link so they can set a password,
// sign in, and refine their business details from Settings.
async function handlePaymentLinkCheckout(
  session: Stripe.Checkout.Session,
  planId: PaidPlanId,
  customerId: string,
  subscriptionId: string,
) {
  const email = session.customer_details?.email;
  if (!email) {
    console.error("[webhooks/stripe] payment link checkout has no customer email");
    return;
  }

  const admin = createAdminClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { redirectTo: `${appUrl}/auth/callback?next=/overview` },
  });

  if (linkError || !linkData.user) {
    // Most likely cause: a Supabase Auth user with this email already
    // exists (someone who paid again, or already has a Ringly account).
    // Not auto-merged into an existing account — that needs a person to
    // look at it, not a silent webhook decision.
    console.error("[webhooks/stripe] couldn't invite payment-link customer:", linkError, { email });
    return;
  }

  const businessName = businessNameFromCustomFields(session);
  const pending: PendingSignup = {
    businessName,
    businessType: "other",
    phone: null,
    website: null,
    callMode: "missed",
    openDays: DEFAULT_OPEN_DAYS,
    opensAt: "08:00",
    closesAt: "17:00",
    planId,
  };

  const result = await provisionBusinessForUser(linkData.user.id, pending, {
    customerId,
    subscriptionId,
  });
  if ("error" in result) {
    console.error("[webhooks/stripe] payment-link provisioning failed:", result.error);
    return;
  }

  const sent = await sendPaymentLinkWelcomeEmail({
    email,
    businessName,
    planName: getPlan(planId).name,
    actionLink: linkData.properties.action_link,
  });
  if ("error" in sent) {
    // The account and business already exist at this point — logged, not
    // retried, since the customer can still use Supabase's own "forgot
    // password" flow from the login page to get in.
    console.error("[webhooks/stripe] welcome email failed:", sent.error);
  }
}
