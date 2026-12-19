import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function BillingPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("plan_id")
    .eq("id", membership?.businessId ?? "")
    .maybeSingle();

  const planId = business?.plan_id ?? "unset";
  const hasPlan = planId !== "unset";

  return (
    <div className="frame">
      <div className="top">
        <h1>Billing and subscription</h1>
      </div>
      <div className="g2 wide">
        <div className="stack">
          <section className="card">
            <div className="split">
              <div>
                <h2>{hasPlan ? `${planId} plan` : "No plan selected"}</h2>
              </div>
              <button className="btn" type="button" disabled>
                Change plan
              </button>
            </div>
          </section>
          <section className="card">
            <h2>Invoices</h2>
            <p className="empty">No invoices yet.</p>
          </section>
        </div>
        <div className="stack">
          <section className="card">
            <h2>Payment method</h2>
            <p className="sub">No payment method on file yet.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
