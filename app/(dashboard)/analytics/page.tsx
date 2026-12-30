import { getAnalytics, type AnalyticsRangeDays } from "@/lib/actions/analytics";
import { RangeSelect } from "./range-select";
import { CustomAnalyticsSection } from "./custom-analytics-section";
import { requirePageAccess } from "@/lib/require-permission";
import { createClient } from "@/lib/supabase/server";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { canAccessCustomAnalytics, minimumPlanFor } from "@/lib/entitlements";
import type { PlanId } from "@/lib/plans";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function secondsDelta(delta: number): string {
  const dir = delta <= 0 ? "Down" : "Up";
  return `${dir} ${Math.abs(delta)} sec on the period before`;
}

function pointsDelta(delta: number): string {
  const dir = delta <= 0 ? "Down" : "Up";
  return `${dir} ${Math.abs(delta)} points on the period before`;
}

function OutcomeRow({ label, count, pct }: { label: string; count: number; pct: number }) {
  return (
    <div>
      <div className="split" style={{ marginBottom: 6 }}>
        <span>{label}</span>
        <span className="row" style={{ gap: 10 }}>
          <b className="num">{count}</b>
          <span className="sub">{pct}%</span>
        </span>
      </div>
      <div className="meter">
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  detail,
  delta,
}: {
  label: string;
  value: string | null;
  // Not shown when value is null — an explanatory line next to an em dash
  // reads as an excuse, not a clean empty state.
  detail: string;
  delta: string | null;
}) {
  return (
    <div className="card">
      <span className="sub">{label}</span>
      <p className="big" style={{ fontSize: 34, marginTop: 4, color: value === null ? "var(--muted)" : undefined }}>
        {value ?? "—"}
      </p>
      {value !== null && <p className="sub">{detail}</p>}
      {delta && (
        <p className="sub" style={{ color: "var(--green)", fontWeight: 550, marginTop: 10 }}>
          {delta}
        </p>
      )}
    </div>
  );
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const { range } = await searchParams;
  const rangeDays: AnalyticsRangeDays = range === "30" ? 30 : range === "90" ? 90 : 7;

  const membership = await requirePageAccess("reports");
  let hasCustomAnalytics = false;
  let currentPlanId: PlanId = "free";
  const customAnalyticsMinPlan = minimumPlanFor("customAnalytics");
  if (membership) {
    const supabase = await createClient();
    currentPlanId = await getBusinessPlanId(supabase, membership.businessId);
    hasCustomAnalytics = canAccessCustomAnalytics(currentPlanId);
  }

  const result = await getAnalytics(rangeDays);
  const loadError = "error" in result ? result.error : null;
  const data = "error" in result ? null : result;
  const max = data ? Math.max(1, ...data.conversations.bars.map((b) => b.count)) : 1;

  return (
    <div className="frame">
      <div className="top">
        <div>
          <h1>Analytics and reports</h1>
        </div>
        <div className="row">
          <RangeSelect rangeDays={rangeDays} />
          <button className="btn soft" type="button" disabled>
            Export CSV
          </button>
          <button className="btn soft" type="button" disabled>
            Schedule report
          </button>
        </div>
      </div>

      {loadError && (
        <p className="err" role="alert" style={{ marginBottom: 12 }}>
          {loadError}
        </p>
      )}

      <div className="stack">
        <div className="g2 wide">
          <section className="card">
            <div className="split">
              <h2>Conversations</h2>
              {data && data.hasAnyCalls && (
                <span>
                  <b className="num">{data.conversations.total.toLocaleString("en")}</b> total
                  {data.conversations.changePct !== null &&
                    `, ${data.conversations.changePct >= 0 ? "up" : "down"} ${Math.abs(
                      data.conversations.changePct,
                    )}%`}
                </span>
              )}
            </div>
            {!data || !data.hasAnyCalls ? (
              <p className="empty">
                No data yet. Charts show up here once Ringly starts handling calls.
              </p>
            ) : (
              <>
                <div
                  className="bars"
                  role="img"
                  aria-label={data.conversations.bars.map((b) => `${b.label} ${b.count}`).join(", ")}
                >
                  {data.conversations.bars.map((b, i) => (
                    <div key={i}>
                      {b.count}
                      <i style={{ height: `${(b.count / max) * 84}%` }} />
                    </div>
                  ))}
                </div>
                <div className="axis">
                  {data.conversations.bars.map((b, i) => (
                    <span key={i}>{b.label}</span>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="card">
            <h2>How conversations ended</h2>
            <p className="sub" style={{ marginTop: 4, marginBottom: 18 }}>
              Each conversation ends with one outcome
            </p>
            {!data || !data.hasAnyCalls ? (
              <p className="empty">No data yet.</p>
            ) : (
              <div className="stack" style={{ gap: 14 }}>
                {data.outcomes.map((o) => (
                  <OutcomeRow key={o.label} label={o.label} count={o.count} pct={o.pct} />
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="g4">
          <StatTile
            label="Booking rate"
            value={data?.bookingRate ? `${data.bookingRate.pct}%` : null}
            detail={
              data?.bookingRate
                ? `${data.bookingRate.bookedCount} of ${data.bookingRate.intentCount} people who asked to book`
                : ""
            }
            delta={null}
          />
          <StatTile
            // Internally this metric is unavailable, not merely empty — Retell
            // doesn't expose a reliable call-start-to-first-response
            // timestamp, so there is no query or future data that would ever
            // populate this. value stays permanently null; see detail (hidden
            // while null, kept here for anyone reading the code).
            label="First reply"
            value={null}
            detail="Retell doesn't expose a reliable call-start-to-first-response timestamp — not shown rather than estimated"
            delta={null}
          />
          <StatTile
            label="Average call"
            value={data?.avgCallDurationSeconds != null ? formatDuration(data.avgCallDurationSeconds) : null}
            detail="Phone calls only, start to hang-up"
            delta={
              data?.avgCallDurationChangeSeconds != null
                ? secondsDelta(data.avgCallDurationChangeSeconds)
                : null
            }
          />
          <StatTile
            label="Repeat callers"
            value={data?.repeatCallerPct != null ? `${data.repeatCallerPct}%` : null}
            detail="From a phone number seen before (texts and email aren't tracked yet)"
            delta={data?.repeatCallerChangePct != null ? pointsDelta(data.repeatCallerChangePct) : null}
          />
        </div>

        <div className="g3">
          <section className="card">
            <h2>Missed calls</h2>
            <p className="sub" style={{ marginTop: 4, marginBottom: 18 }}>
              Calls nobody picked up
            </p>
            {!data || !data.hasAnyCalls ? (
              <p className="empty">No data yet.</p>
            ) : (
              <div className="stack" style={{ gap: 14 }}>
                <div>
                  <div className="split" style={{ marginBottom: 6 }}>
                    <span>Missed calls</span>
                    <b className="num">{data.missedCalls}</b>
                  </div>
                  <div className="meter">
                    <i style={{ width: data.missedCalls > 0 ? "100%" : "0%" }} />
                  </div>
                </div>
                <p className="empty" style={{ padding: "8px 0", textAlign: "left" }}>
                  Text-back and reply tracking aren&apos;t built yet.
                </p>
              </div>
            )}
          </section>

          <section className="card">
            <h2>Booking changes</h2>
            <p className="sub" style={{ marginTop: 4, marginBottom: 18 }}>
              From the schedule
            </p>
            {!data || !data.hasAnyAppointments ? (
              <p className="empty">No bookings yet.</p>
            ) : (
              <>
                <div className="stack" style={{ gap: 14 }}>
                  <div className="split">
                    <span>Booked by Ringly</span>
                    <b className="num">{data.bookedByRingly}</b>
                  </div>
                  <div className="split">
                    <span>Cancelled</span>
                    <b className="num">{data.cancelled}</b>
                  </div>
                  <div className="split">
                    <span>Moved</span>
                    <span className="sub">Not tracked yet</span>
                  </div>
                  <div className="split">
                    <span>Filled from the waitlist</span>
                    <span className="sub">Not tracked yet</span>
                  </div>
                </div>
                <p className="sub" style={{ marginTop: 18 }}>
                  <b style={{ color: "var(--ink)" }}>{data.cancelled}</b> booking
                  {data.cancelled === 1 ? "" : "s"} cancelled in this period.
                </p>
              </>
            )}
          </section>

          <section className="card">
            <h2>Reminders</h2>
            <p className="sub" style={{ marginTop: 4, marginBottom: 18 }}>
              Texts sent before appointments, and what people replied
            </p>
            <p className="empty">
              Appointment reminders aren&apos;t built yet — this needs outbound SMS, which isn&apos;t set
              up.
            </p>
          </section>
        </div>

        <CustomAnalyticsSection
          hasAccess={hasCustomAnalytics}
          currentPlanId={currentPlanId}
          minPlanId={customAnalyticsMinPlan}
          data={
            data
              ? {
                  outcomes: data.outcomes,
                  bookingRate: data.bookingRate,
                  repeatCallerPct: data.repeatCallerPct,
                }
              : null
          }
        />
      </div>
    </div>
  );
}
