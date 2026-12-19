// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default function CustomersPage() {
  return (
    <div className="frame">
      <div className="top">
        <h1>Customers</h1>
        <p className="sub">Everyone who has called, texted or emailed.</p>
      </div>
      <section className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <div className="search">
            <input
              type="search"
              aria-label="Search customers"
              placeholder="Search by name, number or email"
              disabled
            />
          </div>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Contact</th>
                <th>Last heard from</th>
                <th>Messages</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={5}>
                  No customers yet. They&apos;ll show up here the first time
                  Ringly takes a call, text or email.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
