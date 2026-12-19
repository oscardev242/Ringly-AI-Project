// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

const ALERT_TYPES = [
  "New lead",
  "Handoff to a person",
  "Missed call",
  "Appointment booked or changed",
  "Payment or plan issue",
];

export default function NotificationsPage() {
  return (
    <div className="frame">
      <div className="top">
        <h1>Notifications</h1>
      </div>
      <div className="g2">
        <section className="card">
          <h2>Recent</h2>
          <p className="empty">Nothing yet.</p>
        </section>
        <section className="card">
          <h2>How you hear about it</h2>
          <table className="matrix">
            <thead>
              <tr>
                <th>When this happens</th>
                <th>Email</th>
                <th>Text</th>
                <th>Push</th>
              </tr>
            </thead>
            <tbody>
              {ALERT_TYPES.map((a) => (
                <tr key={a}>
                  <td>{a}</td>
                  <td>
                    <input
                      type="checkbox"
                      className="sw"
                      role="switch"
                      aria-label={`${a} by email`}
                      disabled
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      className="sw"
                      role="switch"
                      aria-label={`${a} by text`}
                      disabled
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      className="sw"
                      role="switch"
                      aria-label={`${a} by push`}
                      disabled
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="sub" style={{ marginTop: 14 }}>
            Saving these preferences is coming soon.
          </p>
        </section>
      </div>
    </div>
  );
}
