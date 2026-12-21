import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getEndUserAccount, getPrimaryCalendarName } from "@/lib/apiroc";

function redirectTo(path: string) {
  return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL ?? ""}${path}`);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const endUserAccountId = searchParams.get("endUserAccountId");
  const stateRaw = searchParams.get("state");

  if (!endUserAccountId || !stateRaw) {
    // The provider's own consent screen can redirect back with no account id
    // if the user declines — that's a normal outcome, not a crash.
    return redirectTo("/calendar?calendar_error=declined");
  }

  let businessId: string;
  try {
    const decoded = JSON.parse(
      Buffer.from(stateRaw, "base64url").toString("utf-8"),
    ) as { businessId?: string };
    if (!decoded.businessId) throw new Error("missing businessId");
    businessId = decoded.businessId;
  } catch {
    return redirectTo("/calendar?calendar_error=invalid_state");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return redirectTo("/login");
  }

  let account;
  try {
    account = await getEndUserAccount(endUserAccountId);
  } catch (err) {
    console.error("[calendar/callback] getEndUserAccount failed:", err);
    return redirectTo("/calendar?calendar_error=apiroc_unreachable");
  }

  const provider = account.providerType.toLowerCase() as
    | "google"
    | "microsoft"
    | "apple"
    | "caldav";

  const calendarName = await getPrimaryCalendarName(endUserAccountId);

  // RLS (owners-only insert/update on calendar_connections) is the real
  // security boundary here — this insert only succeeds if `user` is an
  // active owner of `businessId`, which is exactly what state claims. A
  // tampered or replayed state value for a business this user doesn't own
  // fails here, not because we checked it in app code, but because the
  // database policy rejects it.
  const { error } = await supabase.from("calendar_connections").upsert(
    {
      business_id: businessId,
      provider,
      apiroc_end_user_account_id: endUserAccountId,
      connected_email: account.email,
      calendar_name: calendarName,
      status: "connected",
      last_error: null,
    },
    { onConflict: "apiroc_end_user_account_id" },
  );

  if (error) {
    console.error("[calendar/callback] calendar_connections upsert failed:", error);
    return redirectTo("/calendar?calendar_error=save_failed");
  }

  return redirectTo("/calendar?calendar_connected=1");
}
