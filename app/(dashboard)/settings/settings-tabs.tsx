"use client";

import { useState } from "react";
import type { TeamMember } from "@/lib/actions/team";
import { TeamAccessPanel } from "./team-access-panel";
import { YourAccess } from "./your-access";

export function SettingsTabs({
  isOwner,
  businessForm,
  members,
  currentUserId,
}: {
  isOwner: boolean;
  businessForm: React.ReactNode;
  members: TeamMember[];
  currentUserId: string | null;
}) {
  const [tab, setTab] = useState<"business" | "team">("business");

  if (!isOwner) {
    const me = members.find((m) => m.userId === currentUserId);
    const ownerName = members.find((m) => m.role === "owner")?.name ?? "The business owner";
    return (
      <div style={{ marginTop: 18 }}>
        <h2>Your access</h2>
        <YourAccess member={me} ownerName={ownerName} />
      </div>
    );
  }

  return (
    <>
      <div className="tabs" role="tablist" aria-label="Settings section" style={{ marginTop: 18, marginBottom: 16 }}>
        <button type="button" aria-pressed={tab === "business"} onClick={() => setTab("business")}>
          Business
        </button>
        <button type="button" aria-pressed={tab === "team"} onClick={() => setTab("team")}>
          Team access
        </button>
      </div>
      {tab === "business" ? businessForm : <TeamAccessPanel members={members} />}
    </>
  );
}
