import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getOAuthAuthorizeUrl, type ApirocProvider } from "@/lib/apiroc";
import { hasReachedCalendarLimit } from "@/lib/plan-limits";

const PROVIDERS = ["google", "microsoft"] as const;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  if (!(PROVIDERS as readonly string[]).includes(provider)) {
    return NextResponse.json({ error: "Unsupported provider" }, { status: 400 });
  }

  // Only a signed-in owner can start a connection — the callback relies on
  // this same check (via RLS) before it writes anything, so a stolen/replayed
  // state value still can't attach a calendar to a business its holder
  // doesn't own.
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return NextResponse.redirect(
      `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/calendar?calendar_error=not_owner`,
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL ?? ""}/login`);
  }

  const calendarLimit = await hasReachedCalendarLimit(supabase, membership.businessId);
  if (calendarLimit.limited) {
    return NextResponse.redirect(
      `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/calendar?calendar_error=plan_limit`,
    );
  }

  const state = Buffer.from(
    JSON.stringify({ businessId: membership.businessId }),
  ).toString("base64url");

  const redirectUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/calendar/callback`;
  const authorizeUrl = getOAuthAuthorizeUrl(provider as ApirocProvider, {
    redirectUrl,
    state,
  });

  return NextResponse.redirect(authorizeUrl);
}
