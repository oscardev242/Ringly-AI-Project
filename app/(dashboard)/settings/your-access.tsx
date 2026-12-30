import { SECTIONS } from "@/lib/permissions";
import type { TeamMember } from "@/lib/actions/team";

const LEVEL_LABEL = { none: "No access", view: "View", manage: "Manage" } as const;

export function YourAccess({ member, ownerName }: { member?: TeamMember; ownerName: string }) {
  if (!member) {
    return <p className="sub">We couldn&apos;t find your access details.</p>;
  }

  return (
    <>
      <p className="sub">{ownerName} decides what you can open. Need more? Ask them directly.</p>
      <div style={{ marginTop: 10 }}>
        {SECTIONS.map((s) => (
          <div className="access-row" key={s.id}>
            <div>
              <b>{s.label}</b>
              <br />
              <span className="sub">{s.detail}</span>
            </div>
            <span className={`chip ${member.permissions[s.id] === "none" ? "off" : member.permissions[s.id] === "manage" ? "ok" : ""}`}>
              {LEVEL_LABEL[member.permissions[s.id]]}
            </span>
          </div>
        ))}
      </div>
      <p className="sub" style={{ marginTop: 14 }}>
        Only the business owner can see billing, change the plan, buy numbers or manage the team.
      </p>
    </>
  );
}
