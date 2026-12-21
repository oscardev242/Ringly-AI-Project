import { getBillingOverview } from "@/lib/actions/billing";
import { BillingClient } from "./billing-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function BillingPage() {
  const overview = await getBillingOverview();

  return (
    <div className="frame">
      <div className="top">
        <h1>Plan and billing</h1>
      </div>
      {"error" in overview ? (
        <section className="card">
          <p className="empty">{overview.error}</p>
        </section>
      ) : (
        <BillingClient overview={overview} />
      )}
    </div>
  );
}
