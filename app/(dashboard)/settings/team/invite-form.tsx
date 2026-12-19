"use client";

import { useActionState } from "react";
import { inviteMember } from "@/lib/actions/team";
import { SubmitButton } from "@/components/submit-button";

export function InviteForm() {
  const [state, formAction] = useActionState(inviteMember, undefined);

  return (
    <form action={formAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <label className="flex flex-1 flex-col gap-1 text-sm font-medium">
        Email
        <input
          name="email"
          type="email"
          required
          className="min-h-11 rounded-xl border border-line px-3"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Role
        <select
          name="role"
          defaultValue="staff"
          className="min-h-11 rounded-xl border border-line px-3"
        >
          <option value="staff">Staff (office/dispatch)</option>
          <option value="technician">Technician (field)</option>
        </select>
      </label>
      <div className="sm:w-40">
        <SubmitButton>Invite</SubmitButton>
      </div>
      {state && "error" in state && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      {state && "success" in state && (
        <p className="text-sm text-green">Invite sent.</p>
      )}
    </form>
  );
}
