"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import crypto from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentMembership } from "@/lib/current-business";
import {
  normalizePermissions,
  presetForPermissions,
  PRESET_PERMISSIONS,
  SECTIONS,
  type Permissions,
  type Preset,
} from "@/lib/permissions";

export type ActionState = { error: string } | { success: true } | undefined;

export type TeamMember = {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  role: "owner" | "staff" | "technician";
  status: "invited" | "active" | "removed";
  preset: Preset;
  permissions: Permissions;
  invitedAt: string;
};

function permissionsFromForm(formData: FormData): Permissions {
  return normalizePermissions(
    Object.fromEntries(SECTIONS.map((s) => [s.id, String(formData.get(`perm_${s.id}`) || "none")])),
  );
}

export async function listTeamMembers(): Promise<{ error: string } | TeamMember[]> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: members, error } = await supabase
    .from("business_members")
    .select("id, user_id, invited_email, invited_name, role, status, preset, permissions, invited_at")
    .eq("business_id", membership.businessId)
    .neq("status", "removed")
    .order("invited_at", { ascending: true });

  if (error) return { error: "Couldn't load the team." };

  const idsNeedingEmail = (members ?? [])
    .filter((m) => m.user_id && (!m.invited_email || !m.invited_name))
    .map((m) => m.user_id as string);

  const authById = new Map<string, { email?: string; firstName?: string; lastName?: string }>();
  if (idsNeedingEmail.length) {
    const admin = createAdminClient();
    const results = await Promise.all(idsNeedingEmail.map((id) => admin.auth.admin.getUserById(id)));
    results.forEach((r, i) => {
      if (r.data.user) {
        authById.set(idsNeedingEmail[i], {
          email: r.data.user.email,
          firstName: r.data.user.user_metadata?.first_name,
          lastName: r.data.user.user_metadata?.last_name,
        });
      }
    });
  }

  return (members ?? []).map((m): TeamMember => {
    const resolved = m.user_id ? authById.get(m.user_id) : undefined;
    const email = m.invited_email ?? resolved?.email ?? "";
    const name =
      m.invited_name ||
      [resolved?.firstName, resolved?.lastName].filter(Boolean).join(" ") ||
      email ||
      "Team member";
    const permissions = normalizePermissions(m.permissions);
    return {
      id: m.id,
      userId: m.user_id,
      name,
      email,
      role: m.role,
      status: m.status,
      preset: (m.preset as Preset) ?? presetForPermissions(permissions),
      permissions,
      invitedAt: m.invited_at,
    };
  });
}

export async function inviteMember(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    return { error: "Only the business owner can invite teammates." };
  }

  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const presetRaw = String(formData.get("preset") || "office");
  const preset: Exclude<Preset, "custom"> = (["office", "technician", "view_only"] as const).includes(
    presetRaw as "office" | "technician" | "view_only",
  )
    ? (presetRaw as "office" | "technician" | "view_only")
    : "office";

  if (!name) return { error: "Enter their name." };
  if (!email || !email.includes("@")) return { error: "Enter a valid email." };

  const supabase = await createClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("name")
    .eq("id", membership.businessId)
    .maybeSingle();

  // business_members' unique constraint is on (business_id, user_id), which
  // doesn't catch this — a pending invite has no user_id yet, and Postgres
  // treats every null as distinct — so a duplicate-email check has to be
  // explicit here instead.
  const { data: existing } = await supabase
    .from("business_members")
    .select("id")
    .eq("business_id", membership.businessId)
    .eq("invited_email", email)
    .neq("status", "removed")
    .maybeSingle();
  if (existing) {
    return { error: "That person is already a member or already invited." };
  }

  const token = crypto.randomBytes(24).toString("hex");

  const { data: inserted, error } = await supabase
    .from("business_members")
    .insert({
      business_id: membership.businessId,
      invited_email: email,
      invited_name: name,
      invited_by: membership.userId,
      role: "staff",
      status: "invited",
      preset,
      permissions: PRESET_PERMISSIONS[preset],
      invite_token: token,
    })
    .select("id")
    .maybeSingle();

  if (error) {
    return {
      error:
        error.code === "23505"
          ? "That person is already a member or already invited."
          : "Couldn't send the invite. Please try again.",
    };
  }

  const { sendTeamInviteEmail } = await import("@/lib/email");
  const sent = await sendTeamInviteEmail({
    to: email,
    inviteeName: name,
    inviterName: membership.firstName,
    businessName: business?.name ?? membership.businessName,
    token,
  });
  if ("error" in sent) {
    // Don't leave a silent, un-emailed invite behind — the owner was just
    // told this didn't work, so it shouldn't still show up in their list.
    if (inserted) await supabase.from("business_members").delete().eq("id", inserted.id);
    return sent;
  }

  revalidatePath("/settings");
  return { success: true };
}

export async function resendInvite(memberId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can resend invites." };

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("business_members")
    .select("invited_email, invited_name")
    .eq("id", memberId)
    .eq("business_id", membership.businessId)
    .eq("status", "invited")
    .maybeSingle();

  if (!row) return { error: "That invitation can't be found." };

  const token = crypto.randomBytes(24).toString("hex");
  const { error } = await supabase
    .from("business_members")
    .update({ invite_token: token, invited_at: new Date().toISOString() })
    .eq("id", memberId);
  if (error) return { error: "Couldn't resend the invite. Please try again." };

  const { sendTeamInviteEmail } = await import("@/lib/email");
  const sent = await sendTeamInviteEmail({
    to: row.invited_email ?? "",
    inviteeName: row.invited_name ?? "there",
    inviterName: membership.firstName,
    businessName: membership.businessName,
    token,
  });
  if ("error" in sent) return sent;

  revalidatePath("/settings");
  return { success: true };
}

export async function revokeInvite(memberId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can revoke invites." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("business_members")
    .delete()
    .eq("id", memberId)
    .eq("business_id", membership.businessId)
    .eq("status", "invited");
  if (error) return { error: "Couldn't revoke that invite. Please try again." };

  revalidatePath("/settings");
  return { success: true };
}

export async function removeMember(memberId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can remove teammates." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("business_members")
    .delete()
    .eq("id", memberId)
    .eq("business_id", membership.businessId)
    .neq("role", "owner");
  if (error) return { error: "Couldn't remove that teammate. Please try again." };

  revalidatePath("/settings");
  return { success: true };
}

export async function updateMemberPermissions(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can change permissions." };

  const memberId = String(formData.get("memberId") || "");
  if (!memberId) return { error: "Missing member." };

  const permissions = permissionsFromForm(formData);
  const preset = presetForPermissions(permissions);

  const supabase = await createClient();
  const { error } = await supabase
    .from("business_members")
    .update({ permissions, preset })
    .eq("id", memberId)
    .eq("business_id", membership.businessId)
    .neq("role", "owner");
  if (error) return { error: "Couldn't save those permissions. Please try again." };

  revalidatePath("/settings");
  return { success: true };
}

export type PendingInvite = { businessName: string; inviteeName: string; email: string };

// Pre-auth lookup for the /invite/[token] page — a service-role read since
// there's no session yet to carry RLS.
export async function getInviteByToken(token: string): Promise<PendingInvite | null> {
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("business_members")
    .select("invited_name, invited_email, business_id, businesses(name)")
    .eq("invite_token", token)
    .eq("status", "invited")
    .maybeSingle();
  if (!row) return null;

  const business = Array.isArray(row.businesses) ? row.businesses[0] : row.businesses;
  return {
    businessName: business?.name ?? "this business",
    inviteeName: row.invited_name ?? "",
    email: row.invited_email ?? "",
  };
}

export type AcceptInviteState = { error: string } | undefined;

// The invited person's own acceptance: creates their own login (never the
// inviter's) and, with the service-role client, binds that fresh user to
// the specific business_members row this token names — found by token, not
// by email, so it works whether or not email confirmation is required.
export async function acceptInvite(token: string, _prevState: AcceptInviteState, formData: FormData): Promise<AcceptInviteState> {
  const password = String(formData.get("password") || "");
  if (password.length < 8 || !/\d/.test(password)) {
    return { error: "Use at least 8 characters, including a number." };
  }

  const admin = createAdminClient();
  const { data: invite } = await admin
    .from("business_members")
    .select("id, invited_name, invited_email")
    .eq("invite_token", token)
    .eq("status", "invited")
    .maybeSingle();

  if (!invite || !invite.invited_email) {
    return { error: "This invitation link is no longer valid. Ask the business owner to resend it." };
  }

  const [firstName, ...rest] = (invite.invited_name || "").trim().split(/\s+/);
  const lastName = rest.join(" ");

  const supabase = await createClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email: invite.invited_email,
    password,
    options: {
      data: { first_name: firstName || invite.invited_name || "there", last_name: lastName },
      emailRedirectTo: `${appUrl}/auth/callback?next=/overview`,
    },
  });

  if (signUpError || !signUpData.user) {
    return {
      error:
        signUpError?.message === "User already registered"
          ? "An account with this email already exists — sign in instead."
          : "Couldn't create your account. Please try again.",
    };
  }

  await admin
    .from("business_members")
    .update({ user_id: signUpData.user.id, status: "active", invite_token: null })
    .eq("id", invite.id);

  if (!signUpData.session) {
    redirect("/signup/check-email");
  }
  redirect("/overview");
}
