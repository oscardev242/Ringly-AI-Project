"use client";

import { useEffect, useMemo, useState } from "react";
import {
  getProfileStats,
  type ProfileOverview,
  type ProfilePeriod,
  type ProfileStat,
  type ProfileStats,
} from "@/lib/actions/profile";

const PERIODS: { id: ProfilePeriod; label: string }[] = [
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "91", label: "3 months" },
  { id: "year", label: "This year" },
  { id: "custom", label: "Custom" },
];

function initialsOf(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function ProfileClient({ overview }: { overview: ProfileOverview }) {
  const [period, setPeriod] = useState<ProfilePeriod>("30");
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(todayIso());
  const [dateError, setDateError] = useState<string | null>(null);
  const [stats, setStats] = useState<ProfileStats | { error: string } | null>(null);

  useEffect(() => {
    if (period === "custom") {
      if (from > to) {
        setDateError("Choose a start date before the end date.");
        return;
      }
      setDateError(null);
    }
    getProfileStats({ period, fromIso: period === "custom" ? from : undefined, toIso: period === "custom" ? to : undefined }).then(
      setStats,
    );
  }, [period, from, to]);

  const peak = useMemo(() => {
    if (!stats || "error" in stats) return 1;
    return Math.max(1, ...stats.bars.map((b) => b.count));
  }, [stats]);
  const step = useMemo(() => {
    const candidates = [1, 2, 5, 10, 20, 25, 50, 100, 250, 500];
    return candidates.find((v) => v * 4 >= peak) ?? 1000;
  }, [peak]);
  const top = Math.ceil(peak / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);

  const barCount = stats && !("error" in stats) ? stats.bars.length : 0;
  const dense = barCount > 20;
  const axisStep = Math.max(1, Math.ceil(barCount / 10));

  return (
    <>
      <section aria-labelledby="who">
        <div className="profile-who">
          <span className="profile-avatar" aria-hidden="true">
            {initialsOf(overview.firstName || overview.businessName)}
          </span>
          <div>
            <h1 id="who">{overview.businessName}</h1>
            <p className="sub">Managed by {overview.firstName}</p>
          </div>
          <a className="btn soft" href="/settings">
            Manage details
          </a>
        </div>
        <dl className="card profile-details">
          <div>
            <dt>Business phone</dt>
            <dd>{overview.phone || "Not set"}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{overview.email || "Not set"}</dd>
          </div>
          <div>
            <dt>Business type</dt>
            <dd>{overview.businessType}</dd>
          </div>
          <div>
            <dt>AI receptionist number</dt>
            <dd>{overview.receptionistNumber || "Not connected"}</dd>
          </div>
          <div>
            <dt>Opening hours</dt>
            <dd>{overview.openDaysLabel}</dd>
          </div>
          <div>
            <dt>Plan</dt>
            <dd>{overview.planName}</dd>
          </div>
          <div>
            <dt>Member since</dt>
            <dd>{formatDate(overview.memberSinceIso)}</dd>
          </div>
        </dl>
      </section>

      <section className="profile-glance" aria-labelledby="perf">
        <div className="profile-head">
          <div>
            <h2 id="perf">Your business at a glance</h2>
            {stats && !("error" in stats) && (
              <p className="sub" style={{ marginTop: 4 }}>
                {stats.rangeLabel}
              </p>
            )}
          </div>
          <div className="profile-periods" role="group" aria-label="Time period">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={period === p.id}
                onClick={() => setPeriod(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        {period === "custom" && (
          <div className="profile-dates">
            {dateError && (
              <p role="alert">{dateError}</p>
            )}
            <label>
              From
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              To
              <input type="date" value={to} max={todayIso()} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
        )}

        {!stats ? (
          <p className="sub">Loading…</p>
        ) : "error" in stats ? (
          <p className="err" role="alert">
            {stats.error}
          </p>
        ) : (
          <>
            <div className="profile-hero">
              <div className="profile-total" aria-live="polite">
                <h3>Total booked jobs</h3>
                <strong>{stats.totalJobs.toLocaleString("en-US")}</strong>
                <p style={{ margin: 0 }}>{stats.changeText}</p>
              </div>
              <div className={`profile-chart${dense ? " profile-dense" : ""}`}>
                <h3>{stats.chartTitle}</h3>
                <div role="img" aria-label={`Bar chart of ${stats.chartTitle.toLowerCase()}`}>
                  <div className="profile-plot">
                    <div>
                      {ticks.map((v) => (
                        <div key={v} className="profile-tick" style={{ bottom: `${(100 * v) / top}%` }}>
                          <span>{v}</span>
                        </div>
                      ))}
                    </div>
                    <div className="profile-cols">
                      {stats.bars.map((b, i) => {
                        const h = (100 * b.count) / top;
                        const side = i < stats.bars.length * 0.12 ? "l" : i > stats.bars.length * 0.88 ? "r" : "";
                        return (
                          <div className="profile-col" key={`${b.label}-${i}`}>
                            <i style={{ height: `${h}%` }} />
                            <span
                              className="profile-tip"
                              style={{
                                bottom: `calc(${h}% + 8px)`,
                                left: side === "l" ? 0 : side === "r" ? "auto" : "50%",
                                right: side === "r" ? 0 : "auto",
                                transform: side ? "none" : "translateX(-50%)",
                              }}
                            >
                              <b>
                                {b.count} job{b.count === 1 ? "" : "s"}
                              </b>
                              {b.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="profile-axis">
                    {stats.bars.map((b, i) => (
                      <span key={`${b.label}-${i}`}>{i % axisStep === 0 ? b.label : ""}</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="card profile-stats">
              {(
                [
                  ["Calls answered", stats.stats.callsAnswered],
                  ["Calls that booked", stats.stats.bookingRate],
                  ["Booked after hours", stats.stats.bookedAfterHours],
                  ["Completed jobs", stats.stats.completedJobs],
                  ["Cancelled jobs", stats.stats.cancelledJobs],
                  ["New customers", stats.stats.newCustomers],
                ] as [string, ProfileStat][]
              ).map(([label, s]) => (
                <div key={label}>
                  {label}
                  <b>
                    {s.value}
                    {s.suffix}
                  </b>
                  {s.prevText}
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {stats && !("error" in stats) && (
        <div className="profile-lower">
          <section className="profile-freq" aria-labelledby="freq">
            <header className="row" style={{ justifyContent: "space-between" }}>
              <h2 id="freq">Most frequent customers</h2>
              <a href="/customers" className="link">
                View customer base
              </a>
            </header>
            <div className="card profile-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col">Jobs</th>
                    <th scope="col">Usually books</th>
                    <th scope="col">Last booked</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.frequentCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="sub">
                        No bookings in this period
                      </td>
                    </tr>
                  ) : (
                    stats.frequentCustomers.map((c) => (
                      <tr key={c.name + c.lastBookedIso}>
                        <th scope="row">
                          <div className="profile-person">
                            <span aria-hidden="true">{initialsOf(c.name)}</span>
                            {c.name}
                          </div>
                        </th>
                        <td>{c.jobs}</td>
                        <td>{c.topService}</td>
                        <td>{formatDate(c.lastBookedIso)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
          <div className="profile-side">
            <section>
              <h2>Most booked jobs</h2>
              <RankList rows={stats.jobTypes} />
            </section>
            <section>
              <h2>Busiest days</h2>
              <RankList rows={stats.busiestDays} />
            </section>
          </div>
        </div>
      )}
    </>
  );
}

function RankList({ rows }: { rows: { name: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="card profile-rank">
      {rows.length === 0 ? (
        <p className="sub" style={{ margin: 0 }}>
          No data yet.
        </p>
      ) : (
        rows.map((r) => (
          <div key={r.name}>
            <span>{r.name}</span>
            <i style={{ width: `${(100 * r.count) / max}%` }} />
            <b>{r.count.toLocaleString("en-US")}</b>
          </div>
        ))
      )}
    </div>
  );
}
