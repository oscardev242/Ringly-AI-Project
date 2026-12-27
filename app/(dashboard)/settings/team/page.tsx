import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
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

  // Only the owner's row is ever missing invited_email (it's created
  // directly at business provisioning, not via the invite flow below) — look
  // those up by id so every row shows an email, for every viewer, not just
  // when the owner is viewing their own row.
  const idsNeedingEmail = (members ?? [])
    .filter((m) => !m.invited_email && m.user_id)
    .map((m) => m.user_id as string);
  const emailById = new Map<string, string>();
  if (idsNeedingEmail.length) {
    const admin = createAdminClient();
    const results = await Promise.all(
      idsNeedingEmail.map((id) => admin.auth.admin.getUserById(id)),
    );
    results.forEach((r, i) => {
      if (r.data.user?.email) emailById.set(idsNeedingEmail[i], r.data.user.email);
    });
  }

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
                <span>{m.invited_email ?? (m.user_id ? emailById.get(m.user_id) : null) ?? m.user_id}</span>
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
