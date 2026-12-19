import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { InviteForm } from "./invite-form";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function TeamPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();

  const { data: members } = await supabase
    .from("business_members")
    .select("id, invited_email, role, status, user_id")
    .eq("business_id", membership?.businessId ?? "");

  return (
    <div className="frame">
      <div className="top">
        <h1>Team</h1>
      </div>
      <div className="stack">
        {membership?.role === "owner" && (
          <section className="card">
            <h2>Invite a teammate</h2>
            <div style={{ marginTop: 14 }}>
              <InviteForm />
            </div>
          </section>
        )}

        <section className="card">
          <h2>Members</h2>
          <ul className="rows" style={{ marginTop: 16 }}>
            {members?.map((m) => (
              <li key={m.id} className="split">
                <span>{m.invited_email ?? m.user_id}</span>
                <span className="chip">
                  {m.role} · {m.status}
                </span>
              </li>
            ))}
            {!members?.length && <li className="sub">No members yet.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
