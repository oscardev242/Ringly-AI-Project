import { getCurrentMembership } from "@/lib/current-business";
import { AskRingly } from "./ask-ringly";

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
  const membership = await getCurrentMembership();

  return (
    <div className="frame">
      <div className="top">
        <div>
          <h1>Good morning, {membership?.firstName}</h1>
          <p className="sub">
            Here&apos;s what {membership?.businessName} needs today.
          </p>
        </div>
        <span className="chip off">AI receptionist not connected yet</span>
      </div>

      <AskRingly />

      <div className="g4" style={{ marginBottom: 18 }}>
        <Kpi label="Conversations handled" value="0" icon={ChatIcon} />
        <Kpi label="Answered by AI alone" value="—" icon={PersonIcon} />
        <Kpi label="Appointments booked" value="0" icon={CalendarIcon} />
        <Kpi label="Median reply time" value="—" icon={ClockIcon} />
      </div>

      <div className="g3">
        <section className="card">
          <h2>Needs your attention</h2>
          <p className="empty">Nothing needs you right now.</p>
        </section>
        <section className="card">
          <h2>Today&apos;s appointments</h2>
          <p className="empty">No appointments today.</p>
        </section>
        <section className="card">
          <h2>Live activity</h2>
          <p className="empty">
            Activity will show up here once Ringly starts taking calls.
          </p>
        </section>
      </div>
    </div>
  );
}
