import { getBillingOverview } from "@/lib/actions/billing";
import { BillingClient } from "./billing-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ upgraded?: string; upgrade_canceled?: string }>;
}) {
  const { upgraded, upgrade_canceled: upgradeCanceled } = await searchParams;
  const overview = await getBillingOverview();

  return (
    <div className="frame">
      <div className="top">
        <h1>Plan and billing</h1>
      </div>
      {upgraded && (
        <section className="card" style={{ borderColor: "var(--green)" }}>
          <p className="sub">
            Payment confirmed — your new plan is active. If it still shows your old plan below, refresh in a
            few seconds.
          </p>
        </section>
      )}
      {upgradeCanceled && (
        <section className="card">
          <p className="sub">Checkout was canceled — you&apos;re still on your current plan.</p>
        </section>
      )}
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
