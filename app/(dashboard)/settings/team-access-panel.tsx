"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import {
  inviteMember,
  resendInvite,
  revokeInvite,
  removeMember,
  updateMemberPermissions,
  type TeamMember,
} from "@/lib/actions/team";
import {
  PRESET_DESCRIPTION,
  PRESET_LABEL,
  PRESET_PERMISSIONS,
  SECTIONS,
  type Level,
  type Permissions,
  type Preset,
} from "@/lib/permissions";

const LEVELS: Level[] = ["none", "view", "manage"];
const LEVEL_LABEL: Record<Level, string> = { none: "No access", view: "View", manage: "Manage" };

function InviteModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(inviteMember, undefined);
  const [preset, setPreset] = useState<Exclude<Preset, "custom">>("office");

  if (state && "success" in state) {
    return (
      <div
        className="modal-overlay"
        onClick={() => {
          router.refresh();
          onClose();
        }}
      >
        <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
          <h2>Invite sent</h2>
          <p className="sub">They&apos;ll get an email with a link to make their own sign-in.</p>
          <div className="modal-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                router.refresh();
                onClose();
              }}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <h2>Invite a team member</h2>
        <p className="sub">They&apos;ll get an email with a link to make their own sign-in. Never share yours.</p>
        <form action={formAction} style={{ marginTop: 14 }}>
          <div className="g2" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <label className="field">
              <span>Name</span>
              <input name="name" required />
            </label>
            <label className="field">
              <span>Email</span>
              <input name="email" type="email" required />
            </label>
          </div>

          <p style={{ marginTop: 16, marginBottom: 8 }}>
            <b>Starting access</b>
          </p>
          <div className="preset-row">
            {(["office", "technician", "view_only"] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={`preset-btn${preset === p ? " active" : ""}`}
                onClick={() => setPreset(p)}
              >
                <b>{PRESET_LABEL[p]}</b>
                <span>{PRESET_DESCRIPTION[p]}</span>
              </button>
            ))}
          </div>
          <input type="hidden" name="preset" value={preset} />
          <p className="sub">You can change each part once they&apos;ve added.</p>

          {state && "error" in state && (
            <p className="err" role="alert">
              {state.error}
            </p>
          )}

          <div className="modal-actions">
            <button type="button" className="btn soft" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn" disabled={pending}>
              {pending ? "Sending…" : "Send invite"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PermissionEditor({ member }: { member: TeamMember }) {
  const router = useRouter();
  const [permissions, setPermissions] = useState<Permissions>(member.permissions);
  const [, formAction] = useActionState(updateMemberPermissions, undefined);
  const [isPending, startTransition] = useTransition();
  const [removing, setRemoving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  function setLevel(section: keyof Permissions, level: Level) {
    setPermissions((p) => ({ ...p, [section]: level }));
  }

  function save(perm: Permissions) {
    const fd = new FormData();
    fd.set("memberId", member.id);
    for (const s of SECTIONS) fd.set(`perm_${s.id}`, perm[s.id]);
    startTransition(() => {
      formAction(fd);
      setSavedAt(Date.now());
    });
  }

  function applyPreset(preset: Exclude<Preset, "custom">) {
    const next = PRESET_PERMISSIONS[preset];
    setPermissions(next);
    save(next);
  }

  async function handleRemove() {
    setRemoving(true);
    await removeMember(member.id);
    router.refresh();
  }

  const menuLabel = member.status === "invited" ? "What they'll be able to access" : `What ${member.name} can access`;

  return (
    <section className="card">
      <div className="split">
        <h2>{menuLabel}</h2>
        {member.status === "invited" && <span className="chip off">Invited</span>}
      </div>
      {member.email && (
        <p className="sub" style={{ marginTop: 2 }}>
          {member.email}
        </p>
      )}

      <div className="preset-row" style={{ marginTop: 14 }}>
        {(["office", "technician", "view_only"] as const).map((p) => (
          <button key={p} type="button" className={`preset-btn${member.preset === p ? " active" : ""}`} onClick={() => applyPreset(p)}>
            <b>{PRESET_LABEL[p]}</b>
            <span>{PRESET_DESCRIPTION[p]}</span>
          </button>
        ))}
      </div>

      <div style={{ marginTop: 6 }}>
        {SECTIONS.map((s) => (
          <div className="perm-row" key={s.id}>
            <div className="what">
              <b>{s.label}</b>
              <span>{s.detail}</span>
            </div>
            <div className="perm-levels">
              {LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={permissions[s.id] === lvl ? "active" : ""}
                  onClick={() => {
                    const next = { ...permissions, [s.id]: lvl };
                    setLevel(s.id, lvl);
                    save(next);
                  }}
                >
                  {LEVEL_LABEL[lvl]}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className="sub" style={{ marginTop: 10 }}>
        {isPending ? "Saving…" : savedAt ? "Saved." : "You can change each part once they've joined."}
      </p>

      <p className="sub" style={{ marginTop: 14 }}>
        Only you can see billing, change the plan, buy numbers or manage the team.
      </p>

      <button type="button" className="link" style={{ marginTop: 14, color: "var(--red)" }} onClick={handleRemove} disabled={removing}>
        {removing ? "Removing…" : "Remove from team"}
      </button>
    </section>
  );
}

export function TeamAccessPanel({ members }: { members: TeamMember[] }) {
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(
    members.find((m) => m.role !== "owner")?.id ?? null,
  );
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const selected = members.find((m) => m.id === selectedId);

  async function handleResend(id: string) {
    setResendingId(id);
    await resendInvite(id);
    setResendingId(null);
    router.refresh();
  }

  async function handleRevoke(id: string) {
    setRevokingId(id);
    await revokeInvite(id);
    setRevokingId(null);
    if (selectedId === id) setSelectedId(null);
    router.refresh();
  }

  return (
    <div className="team-layout">
      <section className="card">
        <div className="split">
          <h2>{members.length} {members.length === 1 ? "person" : "people"}</h2>
          <button type="button" className="btn" onClick={() => setInviting(true)}>
            Invite
          </button>
        </div>
        <div style={{ marginTop: 10 }}>
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`member-row${selectedId === m.id ? " active" : ""}`}
              onClick={() => setSelectedId(m.id)}
            >
              <span className="who">
                <b>{m.name}</b>
                <span>{m.role === "owner" ? "Full control" : PRESET_LABEL[m.preset]}</span>
              </span>
              {m.status === "invited" ? (
                <span className="chip off">Invited</span>
              ) : m.role === "owner" ? null : (
                <span className="chip ok">Active</span>
              )}
            </button>
          ))}
        </div>
        {selected?.status === "invited" && (
          <div className="row" style={{ marginTop: 14 }}>
            <button type="button" className="btn soft" onClick={() => handleResend(selected.id)} disabled={resendingId === selected.id}>
              {resendingId === selected.id ? "Resending…" : "Resend"}
            </button>
            <button type="button" className="btn soft" onClick={() => handleRevoke(selected.id)} disabled={revokingId === selected.id}>
              {revokingId === selected.id ? "Revoking…" : "Revoke invite"}
            </button>
          </div>
        )}
      </section>

      {selected && selected.role !== "owner" ? (
        <PermissionEditor key={selected.id} member={selected} />
      ) : (
        <section className="card">
          <p className="sub">Select a teammate to see or change what they can access.</p>
        </section>
      )}

      {inviting && <InviteModal onClose={() => setInviting(false)} />}
    </div>
  );
}
