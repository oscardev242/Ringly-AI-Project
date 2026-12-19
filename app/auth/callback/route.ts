import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  PENDING_SIGNUP_COOKIE,
  completeBusinessSetup,
  type PendingSignup,
} from "@/lib/pending-signup";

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
      // Only present right after a signup that needed email confirmation —
      // absent for login, password reset or OAuth, so this can't run
      // business setup on any other kind of callback.
      const cookieStore = await cookies();
      const pendingRaw = cookieStore.get(PENDING_SIGNUP_COOKIE)?.value;
      if (pendingRaw) {
        cookieStore.delete(PENDING_SIGNUP_COOKIE);
        try {
          const pending = JSON.parse(pendingRaw) as PendingSignup;
          await completeBusinessSetup(
            supabase,
            data.user.email ?? "",
            data.user.id,
            pending,
          );
        } catch {
          // Malformed cookie — nothing to recover; let the user into the
          // app, same as an RPC failure above would.
        }
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login`);
}
