"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  PENDING_SIGNUP_COOKIE,
  completeBusinessSetup,
  type PendingSignup,
} from "@/lib/pending-signup";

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
  const planId = String(formData.get("planId") || "unset");

  if (!firstName || !email || !password) {
    return { error: "Fill in your name, email and password." };
  }
  if (password.length < 8 || !/\d/.test(password)) {
    return { error: "Use at least 8 characters, including a number." };
  }
  if (!businessName) {
    return { error: "Enter your business name." };
  }

  const supabase = await createClient();
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { first_name: firstName },
      emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/auth/callback`,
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

  if (!signUpData.session) {
    // Email confirmation is required, so this request has no session for
    // the new user — the browser may still be carrying a *different*
    // account's session cookie. Running create_business_with_owner now
    // would attach the new business to whoever that cookie belongs to,
    // not to this signup. Defer it until auth/callback establishes this
    // user's own session after they click the confirmation link.
    const cookieStore = await cookies();
    cookieStore.set(PENDING_SIGNUP_COOKIE, JSON.stringify(pending), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60,
      path: "/",
    });
    redirect("/signup/check-email");
  }

  // Confirmation wasn't required, so signUp() above already gave this
  // request a real session for the new user — safe to set up now.
  const setupResult = await completeBusinessSetup(
    supabase,
    email,
    signUpData.user.id,
    pending,
  );
  if (setupResult?.error) return setupResult;

  redirect("/overview");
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
    redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/auth/callback?next=/settings/team`,
  });

  return undefined;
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
