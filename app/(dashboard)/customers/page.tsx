import { listCustomersForBase } from "@/lib/actions/messages";
import { requirePageAccess } from "@/lib/require-permission";
import { hasAccess } from "@/lib/permissions";
import { getCallHistory } from "@/lib/actions/phone";
import { CustomersClient } from "./customers-client";
import { CallInbox } from "./conversations/call-inbox";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function CustomersPage() {
  const membership = await requirePageAccess("customers_calls");
  const [customersResult, callsResult] = await Promise.all([
    listCustomersForBase(),
    getCallHistory(),
  ]);
  const loadError = "error" in customersResult ? customersResult.error : null;
  const customers = "error" in customersResult ? [] : customersResult;
  const callsError = "error" in callsResult ? callsResult.error : null;
  const calls = "error" in callsResult ? [] : callsResult;

  return (
    <>
      {loadError && (
        <p className="err" role="alert" style={{ marginBottom: 12 }}>
          {loadError}
        </p>
      )}
      <CustomersClient
        initialCustomers={customers}
        canManage={!!membership && hasAccess(membership.permissions.customers_calls, "manage")}
        businessName={membership?.businessName ?? ""}
      />

      <div className="top" style={{ marginTop: 28 }}>
        <h2>Conversations</h2>
        <p className="sub">Every call, text and email in one inbox.</p>
      </div>
      {callsError && (
        <p className="err" role="alert" style={{ marginBottom: 12 }}>
          {callsError}
        </p>
      )}
      <CallInbox calls={calls} />
    </>
  );
}
