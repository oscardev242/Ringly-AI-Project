"use client";

import { useState } from "react";
import { UpgradePopup } from "@/components/upgrade-popup";
import type { AnalyticsOutcomeRow } from "@/lib/actions/analytics";
import type { PlanId } from "@/lib/plans";

// Enterprise/Custom-only "custom-built metrics and analytics" per the
// subscription-tiers spec. Rather than invent placeholder metrics, this
// reuses the real, already-computed analytics data (outcome breakdown,
// booking rate, repeat-caller rate) the base dashboard already fetches —
// just presented as the deeper cross-cut non-Enterprise plans don't get.
export function CustomAnalyticsSection({
  hasAccess,
  currentPlanId,
  minPlanId,
  data,
}: {
  hasAccess: boolean;
  currentPlanId: PlanId;
  minPlanId: PlanId;
  data: {
    outcomes: AnalyticsOutcomeRow[];
    bookingRate: { bookedCount: number; intentCount: number; pct: number } | null;
    repeatCallerPct: number | null;
  } | null;
}) {
  const [showUpgrade, setShowUpgrade] = useState(false);

  if (!hasAccess) {
    return (
      <section className="card" style={{ opacity: 0.85 }}>
        <div className="split">
          <div>
            <h2>Custom-built metrics and analytics</h2>
            <p className="sub" style={{ marginTop: 4 }}>
              A deeper cross-cut of your call and booking data, built for your business.
            </p>
          </div>
          <span className="chip off">Not on your plan</span>
        </div>
        <button className="btn soft" type="button" style={{ marginTop: 14 }} onClick={() => setShowUpgrade(true)}>
          See what plan you need for this
        </button>
        <UpgradePopup
          open={showUpgrade}
          featureName="Custom-built metrics and analytics"
          reasonText="Custom analytics isn't included on your current plan."
          currentPlanId={currentPlanId}
          minPlanId={minPlanId}
          benefits={["A deeper breakdown of outcomes, bookings and repeat callers", "Custom-built reporting for your business"]}
          onClose={() => setShowUpgrade(false)}
        />
      </section>
    );
  }

  return (
    <section className="card">
      <h2>Custom-built metrics and analytics</h2>
      {!data ? (
        <p className="empty" style={{ marginTop: 14 }}>
          No data yet.
        </p>
      ) : (
        <div className="g3" style={{ marginTop: 14 }}>
          <div>
            <span className="sub">Outcome breakdown</span>
            <ul style={{ margin: "10px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 6 }}>
              {data.outcomes.length === 0 ? (
                <li className="sub">No calls yet.</li>
              ) : (
                data.outcomes.map((o) => (
                  <li key={o.label} className="split">
                    <span className="sub">{o.label}</span>
                    <span className="sub num">
                      {o.count} ({o.pct}%)
                    </span>
                  </li>
                ))
              )}
            </ul>
          </div>
          <div>
            <span className="sub">Booking conversion</span>
            <p className="big" style={{ fontSize: 28, marginTop: 6 }}>
              {data.bookingRate ? `${data.bookingRate.pct}%` : "—"}
            </p>
            {data.bookingRate && (
              <p className="sub">
                {data.bookingRate.bookedCount} booked of {data.bookingRate.intentCount} with booking intent
              </p>
            )}
          </div>
          <div>
            <span className="sub">Repeat caller rate</span>
            <p className="big" style={{ fontSize: 28, marginTop: 6 }}>
              {data.repeatCallerPct !== null ? `${data.repeatCallerPct}%` : "—"}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
