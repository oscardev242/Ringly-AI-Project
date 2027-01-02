import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { listTeamMembers } from "@/lib/actions/team";
import { BusinessSettingsForm } from "./business-settings-form";
import { BusinessAvatar, BusinessPhotoUpload } from "./business-photo";
import { SettingsTabs } from "./settings-tabs";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function SettingsPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("name, phone, website, opens_at, closes_at, timezone")
    .eq("id", membership?.businessId ?? "")
    .maybeSingle();

  const isOwner = membership?.role === "owner";
  const teamResult = await listTeamMembers();
  const owner = Array.isArray(teamResult) ? teamResult.find((m) => m.role === "owner") : undefined;

  return (
    <div className="frame">
      <div className="top">
        <h1>Business settings</h1>
      </div>

      <section className="card" style={{ marginBottom: 18 }}>
        <div className="profile-head">
          <div className="profile-id">
            <BusinessAvatar url={membership?.businessPhotoUrl ?? null} />
            <div>
              <h2 style={{ margin: 0 }}>{membership?.businessName ?? "Your business"}</h2>
              <p className="sub" style={{ margin: 0 }}>
                Managed by {owner?.name ?? membership?.firstName ?? "the owner"}
              </p>
            </div>
          </div>
          {isOwner && membership && (
            <BusinessPhotoUpload businessId={membership.businessId} photoUrl={membership.businessPhotoUrl} />
          )}
        </div>

        <SettingsTabs
          isOwner={isOwner}
          businessForm={
            isOwner ? (
              <BusinessSettingsForm
                name={business?.name ?? ""}
                phone={business?.phone ?? ""}
                website={business?.website ?? ""}
                opensAt={business?.opens_at ?? "08:00"}
                closesAt={business?.closes_at ?? "17:00"}
                timezone={business?.timezone ?? "Australia/Melbourne"}
              />
            ) : (
              <p className="sub">Only the business owner can change these settings.</p>
            )
          }
          members={Array.isArray(teamResult) ? teamResult : []}
          currentUserId={membership?.userId ?? null}
        />
      </section>
    </div>
  );
}
