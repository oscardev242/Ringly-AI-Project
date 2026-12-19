import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { BusinessSettingsForm } from "./business-settings-form";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function SettingsPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("name, phone, website, opens_at, closes_at")
    .eq("id", membership?.businessId ?? "")
    .maybeSingle();

  const isOwner = membership?.role === "owner";

  return (
    <div className="frame">
      <div className="top">
        <h1>Business settings</h1>
      </div>
      <div className="g2">
        <section className="card">
          <h2>Business profile</h2>
          {isOwner ? (
            <BusinessSettingsForm
              name={business?.name ?? ""}
              phone={business?.phone ?? ""}
              website={business?.website ?? ""}
              opensAt={business?.opens_at ?? "08:00"}
              closesAt={business?.closes_at ?? "17:00"}
            />
          ) : (
            <p className="sub">
              Only the business owner can change these settings.
            </p>
          )}
        </section>
        <div className="stack">
          <section className="card">
            <div className="split">
              <h2>Team</h2>
              <Link href="/settings/team" className="link">
                Manage team
              </Link>
            </div>
            <p className="sub" style={{ marginTop: 10 }}>
              Invite teammates and manage roles.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
