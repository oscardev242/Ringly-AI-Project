import Link from "next/link";
import { getCurrentMembership } from "@/lib/current-business";
import { getOverviewData } from "@/lib/actions/overview";
import { getOverviewBookingSummary } from "@/lib/actions/booking-summaries";
import { AskRingly } from "./ask-ringly";

// startsAt is stored in UTC; timeZone is the business's own (from
// businesses.timezone), not the viewer's browser — so every member sees a
// booking at the time it actually falls at the business, not at wherever
// they happen to be looking at the dashboard from.
function formatBookingTime(iso: string, timeZone: string): { time: string; day: string } {
  const date = new Date(iso);
  const dateKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone });
  const day =
    dateKey(date) === dateKey(new Date())
      ? "Today"
      : date.toLocaleDateString("en-AU", { timeZone, weekday: "long" });
  return {
    time: date.toLocaleTimeString("en-AU", { timeZone, hour: "numeric", minute: "2-digit" }),
    day,
  };
}

function formatPhoneNumber(e164: string | null): string {
  if (!e164) return "an unknown number";
  const match = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
}

function formatRelative(iso: string): string {
  return new Date(iso).toLocaleString("en-AU", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function greetingForTimezone(timezone: string): string {
  const hour =
    Number(
      new Intl.DateTimeFormat("en-AU", { hour: "numeric", hour12: false, timeZone: timezone }).format(
        new Date(),
      ),
    ) % 24;
  if (hour >= 17) return "Good evening";
  if (hour >= 12) return "Good afternoon";
  return "Good morning";
}

// The shared dashboard layout already opts out of instant-navigation
// validation, but per-page segments are still validated independently —
// this page reads the session via the layout's membership check, so it
// needs the same opt-out to stop that redirect from being flagged.
export const instant = false;

function Kpi({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="card kpi">
      <span className="ico">{icon}</span>
      <div>
        {label}
        <strong>{value}</strong>
      </div>
    </div>
  );
}

const ChatIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 3h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8l-4 3.5V13a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
  </svg>
);
const PersonIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="8" r="3.8" />
    <path d="M5 20c0-4 3-6 7-6s7 2 7 6z" />
  </svg>
);
const CalendarIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 2a1 1 0 0 1 1 1v1h6V3a1 1 0 1 1 2 0v1h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V3a1 1 0 0 1 1-1zM5 10v9h14v-9zm3 5h3v3H8z" />
  </svg>
);
const ClockIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.6 4.2 2.4-1 1.7-5.2-3V6h2z" />
  </svg>
);

export default async function OverviewPage() {
  const [membership, result, bookingSummaryResult] = await Promise.all([
    getCurrentMembership(),
    getOverviewData(),
    getOverviewBookingSummary(),
  ]);
  const loadError = result && "error" in result ? result.error : null;
  const data = result && "error" in result ? null : result;
  const bookingSummaryError = "error" in bookingSummaryResult ? bookingSummaryResult.error : null;
  const bookingSummary = "error" in bookingSummaryResult ? null : bookingSummaryResult;

  return (
    <div className="frame">
      <div className="top">
        <div>
          <h1>
            {greetingForTimezone(membership?.timezone ?? "UTC")}, {membership?.firstName}
          </h1>
          <p className="sub">
            Here&apos;s what {membership?.businessName} needs today.
          </p>
        </div>
        <span className={`chip ${data?.isReceptionistConnected ? "" : "off"}`}>
          {data?.isReceptionistConnected
            ? "AI receptionist connected"
            : "AI receptionist not connected yet"}
        </span>
      </div>

      {loadError && (
        <p className="err" role="alert" style={{ marginBottom: 12 }}>
          {loadError}
        </p>
      )}

      <AskRingly />

      <div className="g4" style={{ marginBottom: 18 }}>
        <Kpi label="Conversations handled" value={String(data?.conversationsToday ?? 0)} icon={ChatIcon} />
        <Kpi
          label="Answered by AI alone"
          value={data?.answeredByAiAlonePct != null ? `${data.answeredByAiAlonePct}%` : "—"}
          icon={PersonIcon}
        />
        <Kpi label="Appointments booked" value={String(data?.appointmentsBookedToday ?? 0)} icon={CalendarIcon} />
        <Kpi label="Median reply time" value="—" icon={ClockIcon} />
      </div>

      <div className="g3">
        <section className="card">
          <h2>Needs your attention</h2>
          {!data || data.needsAttention.length === 0 ? (
            <p className="empty">Nothing needs you right now.</p>
          ) : (
            <div className="stack" style={{ gap: 12 }}>
              {data.needsAttention.map((item) => (
                <div key={item.id}>
                  <b style={{ display: "block" }}>{item.label}</b>
                  {item.detail && <span className="sub">{item.detail}</span>}
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <h2>Today&apos;s appointments</h2>
          {!data || "error" in data.todaysAppointments ? (
            <p className="empty">
              {data && "error" in data.todaysAppointments
                ? data.todaysAppointments.error
                : "No appointments today."}
            </p>
          ) : data.todaysAppointments.length === 0 ? (
            <p className="empty">No appointments today.</p>
          ) : (
            <div className="stack" style={{ gap: 12 }}>
              {data.todaysAppointments.map((a) => (
                <div key={a.id} className="split">
                  <span>{a.title}</span>
                  <span className="sub">{formatTime(a.startsAt)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <h2>Live activity</h2>
          {!data || data.liveActivity.length === 0 ? (
            <p className="empty">
              Activity will show up here once Ringly starts taking calls.
            </p>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {data.liveActivity.map((item) => (
                <div key={item.id} className="split">
                  <span>
                    {item.kind === "call"
                      ? item.label.replace(/\+1\d{10}/, (m) => formatPhoneNumber(m))
                      : item.label}
                  </span>
                  <time className="sub">{formatRelative(item.createdAt)}</time>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card" style={{ marginTop: 24 }}>
        <h2>Booking summaries</h2>
        <p className="sub" style={{ marginTop: -4, marginBottom: 18 }}>
          Jobs Ringly has booked for you.
        </p>
        {bookingSummaryError && (
          <p className="err" role="alert">
            {bookingSummaryError}
          </p>
        )}
        {bookingSummary && (
          <>
            <div className="booking-stats">
              <div className="booking-stat">
                <strong>{bookingSummary.bookedToday}</strong>
                <span>Booked today</span>
              </div>
              <div className="booking-stat">
                <strong>{bookingSummary.bookedThisWeek}</strong>
                <span>Booked this week</span>
              </div>
              <div className="booking-stat">
                <strong>{bookingSummary.comingUpCount}</strong>
                <span>Coming up</span>
              </div>
            </div>

            {bookingSummary.nextUp.length > 0 && (
              <>
                <h3 style={{ marginTop: 20, marginBottom: 10 }}>Next up</h3>
                <div className="stack" style={{ gap: 10 }}>
                  {bookingSummary.nextUp.map((b) => {
                    const { time, day } = formatBookingTime(b.startsAt, bookingSummary.timeZone);
                    return (
                      <Link href={`/bookings/${b.id}`} key={b.id} className="booking-row">
                        <div className="booking-row-time">
                          <b>{time}</b>
                          <span className="sub">{day}</span>
                        </div>
                        <div className="booking-row-detail">
                          <b>{b.customerName || "Information wasn't given"}</b>
                          {b.service && <span> · {b.service}</span>}
                        </div>
                        <span className="chip ok">Confirmed</span>
                      </Link>
                    );
                  })}
                </div>
              </>
            )}

            {bookingSummary.nextUp.length === 0 && (
              <p className="empty" style={{ marginTop: 14 }}>
                No jobs booked by the AI receptionist yet — they&apos;ll show up here as soon as one is confirmed.
              </p>
            )}

            <div className="split" style={{ marginTop: 20 }}>
              {bookingSummary.comingUpCount > 0 && (
                <span className="sub">
                  Showing the next {Math.min(3, bookingSummary.nextUp.length)} of {bookingSummary.comingUpCount}{" "}
                  bookings
                </span>
              )}
              <Link href="/bookings" className="btn">
                View all bookings →
              </Link>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
