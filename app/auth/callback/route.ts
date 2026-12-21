import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { activateInviteIfPending, getPendingSignup } from "@/lib/pending-signup";
import { createCheckoutSessionForUser } from "@/lib/actions/billing";
import { isPaidPlanId } from "@/lib/plans";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/overview";

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("[auth/callback] exchangeCodeForSession error:", {
        code: error.code,
        status: error.status,
        message: error.message,
      });
    }
    if (!error && data.user) {
      const email = data.user.email ?? "";

      // Only ever true right after a signup that needed email confirmation
      // — absent for login, password reset or OAuth.
      const wasInvited = await activateInviteIfPending(email, data.user.id);
      if (wasInvited) {
        return NextResponse.redirect(`${origin}${next}`);
      }

      let pending = null;
      try {
        pending = await getPendingSignup(data.user.id);
      } catch (err) {
        // Don't let a lookup failure break login/password-reset/OAuth
        // callbacks that happen to share this route — fall through to the
        // normal `next` redirect instead.
        console.error("[auth/callback] getPendingSignup failed:", err);
      }
      if (pending && isPaidPlanId(pending.planId)) {
        const checkout = await createCheckoutSessionForUser(data.user.id, email, pending.planId);
        if (!("error" in checkout)) {
          return NextResponse.redirect(checkout.url);
        }
        console.error("[auth/callback] checkout session creation failed:", checkout.error);
        return NextResponse.redirect(`${origin}/signup/canceled?plan=${pending.planId}`);
      }

      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login`);
}
