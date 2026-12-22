import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidRetellSignature } from "@/lib/retell";
import { resolveBusinessFromRetellCall } from "@/lib/retell-call";
import { findOrCreateCustomer } from "@/lib/customers";

// The live endpoint behind the save_caller_details custom function
// (lib/retell.ts, saveCallerDetailsTool) — lets the AI save a caller's
// name/email to their Customer Base record the moment it learns them,
// whether or not they ever book a job. See book-appointment/route.ts for
// the request/response contract this mirrors.
type RetellFunctionCallBody = {
  name: string;
  call?: {
    call_id?: string;
    agent_id?: string;
  };
  args?: {
    customer_name?: string;
    customer_email?: string;
  };
};

// Always 200 (except signature/parse failures) — a non-2xx here is "my
// server is broken" to Retell, not "couldn't save it." This tool is silent
// to the caller either way (see saveCallerDetailsTool), so the response
// body is only ever used for the agent's own execution_status_variable.
function toolResult(body: Record<string, unknown>) {
  return NextResponse.json(body);
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-retell-signature");

  if (!isValidRetellSignature(signature, rawBody)) {
    console.error("[webhooks/retell/save-caller-details] invalid signature");
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let payload: RetellFunctionCallBody;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Invalid JSON", { status: 400 });
  }

  const call = payload.call ?? {};
  const args = payload.args ?? {};
  const supabase = createAdminClient();

  const resolved = await resolveBusinessFromRetellCall(supabase, call);
  if (!resolved) {
    console.error(
      "[webhooks/retell/save-caller-details] couldn't resolve a business for call",
      call.call_id,
      call.agent_id,
    );
    return toolResult({ saved: false, reason: "Couldn't identify this business." });
  }
  const { businessId, callerPhoneFallback, isDemo } = resolved;

  const customerName = args.customer_name?.trim() || undefined;
  const customerEmail = args.customer_email?.trim() || undefined;

  if (!customerName && !customerEmail) {
    return toolResult({ saved: false, reason: "Nothing to save yet — no name or email given." });
  }
  // Demo/test call — pretend it saved (this tool is silent to the caller
  // either way, see saveCallerDetailsTool) without writing a real customer
  // record for a call that was never a real customer.
  if (isDemo) {
    return toolResult({ saved: true, demo: true });
  }
  if (!callerPhoneFallback) {
    // No phone to match on — nothing to find-or-create against.
    return toolResult({ saved: false, reason: "No caller phone number to match this against." });
  }

  const result = await findOrCreateCustomer(supabase, {
    businessId,
    phone: callerPhoneFallback,
    name: customerName,
    email: customerEmail,
  });

  if ("error" in result) {
    console.error("[webhooks/retell/save-caller-details] findOrCreateCustomer failed:", result.error);
    return toolResult({ saved: false, reason: "Something went wrong saving that." });
  }

  return toolResult({ saved: true });
}
