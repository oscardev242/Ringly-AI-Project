import { redirect } from "next/navigation";
import { getProfileOverview } from "@/lib/actions/profile";
import { ProfileClient } from "./profile-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function ProfilePage() {
  const overview = await getProfileOverview();
  if ("error" in overview) redirect("/login");

  return (
    <div className="frame">
      <ProfileClient overview={overview} />
    </div>
  );
}
