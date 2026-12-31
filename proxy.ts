import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/signup", "/", "/auth/callback", "/privacy", "/terms", "/sms-consent"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getUser() revalidates against Supabase's Auth server over the network
  // on every request, which right after signIn() can take longer than this
  // redirect decision should ever wait on. getSession() only reads the
  // local session cookie already on the request, with no network call, so
  // it can't lag behind a cookie that was just set. This is only the
  // middleware's fast gate — it isn't the final authority: DashboardLayout
  // still calls the fully network-verified getUser() (via
  // getCurrentMembership()) before rendering any protected page.
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const isPublic =
    PUBLIC_PATHS.some((path) => request.nextUrl.pathname === path) ||
    request.nextUrl.pathname.startsWith("/invite/") ||
    // Every /signup/* sub-page (check-email, custom-received, canceled,
    // activating, payment-received) can be reached before a session exists
    // — signUp() now always requires email confirmation first, so the
    // immediate post-signup redirect to /signup/check-email always lands
    // here with no session yet.
    request.nextUrl.pathname.startsWith("/signup/");

  if (!session && !isPublic) {
    console.error("[proxy] redirecting to /login, no session for:", request.nextUrl.pathname);
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // api/webhooks and api/cron are excluded outright, not added to
  // PUBLIC_PATHS above — Twilio, Retell and Vercel Cron all call these
  // server-to-server with no Supabase session at all (they authenticate via
  // their own request signatures / CRON_SECRET instead), so routing them
  // through the session gate would redirect every real call to /login and
  // silently break the phone integration and the automations cron sweep.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|wav|mp3|ogg|m4a)$).*)",
  ],
};
