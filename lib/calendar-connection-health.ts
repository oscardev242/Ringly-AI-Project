import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getEndUserAccount } from "@/lib/apiroc";

// Apiroc calls throughout lib/booking.ts and lib/actions/calendar.ts can
// fail because the underlying Google/Microsoft/Apple token expired — but
// calendar_connections.status never reflected that, so the dashboard kept
// showing "Connected" indefinitely after a real disconnection. Called from
// the catch block of any Apiroc call that fails, right after the original
// error is logged: checks the account's real status with Apiroc and, only
// if it's genuinely expired or gone, flips our own status to 'error' so the
// UI can prompt a reconnect. A failure here (e.g. Apiroc itself is briefly
// unreachable) is swallowed — it must never mask the original error, and a
// transient check failure shouldn't wrongly mark a healthy connection broken.
export async function markConnectionErrorIfExpired(
  supabase: SupabaseClient,
  connectionId: string,
  endUserAccountId: string,
): Promise<void> {
  try {
    const account = await getEndUserAccount(endUserAccountId);
    if (account.status === "EXPIRED") {
      await supabase
        .from("calendar_connections")
        .update({ status: "error", last_error: "Calendar access expired. Reconnect this calendar." })
        .eq("id", connectionId);
    }
  } catch (err) {
    // Apiroc returns 404 for an end-user account that no longer exists at
    // all (the business revoked access on the provider's side) — that's
    // just as broken as "EXPIRED", so it also gets marked error. Any other
    // failure here (e.g. Apiroc itself briefly unreachable) is transient —
    // leave the connection's status alone rather than risk a false "error".
    if (err instanceof Error && /\b404\b/.test(err.message)) {
      await supabase
        .from("calendar_connections")
        .update({ status: "error", last_error: "Calendar connection no longer exists. Reconnect this calendar." })
        .eq("id", connectionId);
    }
  }
}
