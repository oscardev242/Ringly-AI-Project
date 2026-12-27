"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  activateInviteIfPending,
  storePendingSignup,
  type PendingSignup,
} from "@/lib/pending-signup";
import { createCheckoutSessionForUser } from "@/lib/actions/billing";
import { isPlanId } from "@/lib/plans";
import { sendCustomPlanLeadEmail } from "@/lib/email";
import { provisionBusinessForUser } from "@/lib/pending-signup";

export type ActionState = { error: string } | undefined;

export async function signIn(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  if (!email || !password) {
    return { error: "Enter your email and password." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: "That email and password don't match." };
  }

  redirect("/overview");
}

const BUSINESS_TYPES = [
  "plumbing",
  "electrical",
  "hvac",
  "roofing",
  "locksmith",
  "pest_control",
  "other",
] as const;

const CALL_MODES = ["missed", "after_hours", "all"] as const;

export async function signUp(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const firstName = String(formData.get("firstName") || "").trim();
  const lastName = String(formData.get("lastName") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const businessName = String(formData.get("businessName") || "").trim();
  const businessTypeRaw = String(formData.get("businessType") || "other");
  const businessType = (
    BUSINESS_TYPES as readonly string[]
  ).includes(businessTypeRaw)
    ? businessTypeRaw
    : "other";
  const phone = String(formData.get("phone") || "").trim() || null;
  const website = String(formData.get("website") || "").trim() || null;
  const callModeRaw = String(formData.get("callMode") || "missed");
  const callMode = (CALL_MODES as readonly string[]).includes(callModeRaw)
    ? callModeRaw
    : "missed";
  const opensAt = String(formData.get("opensAt") || "08:00");
  const closesAt = String(formData.get("closesAt") || "17:00");
  let openDays: boolean[];
  try {
    openDays = JSON.parse(String(formData.get("openDays") || "[]"));
  } catch {
    openDays = [true, true, true, true, true, false, false];
  }
  const planIdRaw = String(formData.get("planId") || "");

  if (!firstName || !email || !password) {
    return { error: "Fill in your name, email and password." };
  }
  if (password.length < 8 || !/\d/.test(password)) {
    return { error: "Use at least 8 characters, including a number." };
  }
  if (!businessName) {
    return { error: "Enter your business name." };
  }
  if (!isPlanId(planIdRaw)) {
    return { error: "Choose a plan before creating your account." };
  }
  const planId = planIdRaw;

  const supabase = await createClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const emailRedirectTo =
    planId === "custom"
      ? `${appUrl}/auth/callback?next=/signup/custom-received`
      : planId === "free"
        ? `${appUrl}/auth/callback?next=/overview`
        : `${appUrl}/auth/callback`;
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { first_name: firstName, last_name: lastName },
      emailRedirectTo,
    },
  });

  if (signUpError || !signUpData.user) {
    return {
      error:
        signUpError?.message === "User already registered"
          ? "An account with this email already exists."
          : "Couldn't create your account. Please try again.",
    };
  }

  // An invited staff member joins the business they were invited to, not
  // whichever plan the signup form happened to be set to — checked before
  // any plan-specific branch below, which would otherwise provision a
  // brand-new (and for Free, immediately-live) business for them instead.
  const wasInvitedEarly = await activateInviteIfPending(email, signUpData.user.id);
  if (wasInvitedEarly) {
    if (!signUpData.session) {
      redirect("/signup/check-email");
    }
    redirect("/overview");
  }

  if (planId === "custom") {
    // No Stripe price for Custom — notify sales instead of checking out.
    // Sent now (even if email confirmation is still pending) so the team
    // can follow up right away.
    const sent = await sendCustomPlanLeadEmail({ firstName, email, businessName, businessType, phone, website });
    if ("error" in sent) return sent;

    if (!signUpData.session) {
      redirect("/signup/check-email");
    }
    redirect("/signup/custom-received");
  }

  const pending: PendingSignup = {
    businessName,
    businessType,
    phone,
    website,
    callMode,
    openDays,
    opensAt,
    closesAt,
    planId,
  };

  if (planId === "free") {
    // No Stripe price, no checkout, no trial — Free is a real standalone
    // tier, so the business is provisioned immediately rather than waiting
    // for a payment webhook that will never come. This only needs the
    // user's id, which exists whether or not email confirmation is still
    // pending, so it's safe to do before checking signUpData.session below.
    const result = await provisionBusinessForUser(signUpData.user.id, pending);
    if ("error" in result) return result;

    if (!signUpData.session) {
      redirect("/signup/check-email");
    }
    redirect("/overview");
  }

  // redirect() throws internally, so it must never sit inside this try —
  // catching that throw here would silently swallow the redirect.
  if (!signUpData.session) {
    // Email confirmation is required, so this request has no session for
    // the new user yet. Store the signup payload server-side (not a
    // cookie — the browser may still be carrying a *different* account's
    // session, and the eventual Stripe webhook has no cookie access at
    // all) and pick this back up in auth/callback once they confirm.
    try {
      await storePendingSignup(signUpData.user.id, pending);
    } catch (err) {
      console.error("[signUp] storePendingSignup failed:", err);
      return { error: "Couldn't save your signup details. Please try again." };
    }
    redirect("/signup/check-email");
  }

  // A fresh business, not an invited staff member (already handled above) —
  // plan-first means no
  // business gets created until Stripe confirms payment (see the webhook
  // at app/api/webhooks/stripe/route.ts).
  try {
    await storePendingSignup(signUpData.user.id, pending);
  } catch (err) {
    console.error("[signUp] storePendingSignup failed:", err);
    return { error: "Couldn't save your signup details. Please try again." };
  }

  const checkout = await createCheckoutSessionForUser(signUpData.user.id, email, planId);
  if ("error" in checkout) return checkout;
  redirect(checkout.url);
}

export async function requestPasswordReset(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") || "").trim();
  if (!email) return { error: "Enter the email you sign in with." };

  const supabase = await createClient();
  // Always behave the same whether or not the account exists, so this can't
  // be used to probe which emails are registered.
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/auth/callback?next=/reset-password`,
  });

  return undefined;
}

export async function updatePassword(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const password = String(formData.get("password") || "");
  if (password.length < 8 || !/\d/.test(password)) {
    return { error: "Use at least 8 characters, including a number." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { error: "Couldn't update your password. Request a new reset link and try again." };
  }

  redirect("/overview");
}

export async function signInWithGoogle() {
  const supabase = await createClient();
  const { data } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/auth/callback`,
    },
  });
  if (data.url) redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
