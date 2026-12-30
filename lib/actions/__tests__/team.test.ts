import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(() => { throw new Error("REDIRECT"); }) }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendTeamInviteEmail: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const consumed: { table: string; calls: Record<string, unknown[]> }[] = [];
  const from = vi.fn((table: string) => {
    const result = results[i++] ?? { data: null, error: null };
    const calls: Record<string, unknown[]> = {};
    consumed.push({ table, calls });
    const builder: Record<string, unknown> = {};
    const chain = (name: string) => (...args: unknown[]) => {
      (calls[name] ??= []).push(args);
      return builder;
    };
    builder.insert = chain("insert");
    builder.update = chain("update");
    builder.delete = chain("delete");
    builder.select = chain("select");
    builder.eq = chain("eq");
    builder.neq = chain("neq");
    builder.order = chain("order");
    builder.single = vi.fn(() => Promise.resolve(result));
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  return { from, storage: { from: vi.fn(() => ({ remove: vi.fn() })) }, consumed };
}

const OWNER_MEMBERSHIP = {
  businessId: "11111111-1111-1111-1111-111111111111",
  businessName: "Jamie Plumbing",
  role: "owner" as const,
  firstName: "Jamie",
  userId: "22222222-2222-2222-2222-222222222222",
  businessPhotoUrl: null,
  permissions: {
    calendar: "manage" as const,
    calendar_connections: "manage" as const,
    phone_numbers: "manage" as const,
    customers_calls: "manage" as const,
    business_knowledge: "manage" as const,
    automations: "manage" as const,
    reports: "manage" as const,
  },
  timezone: "UTC",
};

const STAFF_MEMBERSHIP = { ...OWNER_MEMBERSHIP, role: "staff" as const };

async function setup() {
  const { getCurrentMembership } = await import("@/lib/current-business");
  const { createClient } = await import("@/lib/supabase/server");
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { sendTeamInviteEmail } = await import("@/lib/email");
  return {
    getCurrentMembership: vi.mocked(getCurrentMembership),
    createClient: vi.mocked(createClient),
    createAdminClient: vi.mocked(createAdminClient),
    sendTeamInviteEmail: vi.mocked(sendTeamInviteEmail),
  };
}

describe("team actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("inviteMember", () => {
    it("rejects a non-owner", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);

      const { inviteMember } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("name", "Dana");
      fd.set("email", "dana@example.com");
      const res = await inviteMember(undefined, fd);

      expect(res && "error" in res && res.error).toMatch(/only the business owner/i);
    });

    it("rejects a missing name or an invalid email before touching the database", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock([]);
      mocks.createClient.mockResolvedValue(supabase as never);

      const { inviteMember } = await import("@/lib/actions/team");

      const fd1 = new FormData();
      fd1.set("name", "");
      fd1.set("email", "dana@example.com");
      expect((await inviteMember(undefined, fd1)) as { error: string }).toEqual({ error: "Enter their name." });

      const fd2 = new FormData();
      fd2.set("name", "Dana");
      fd2.set("email", "not-an-email");
      expect((await inviteMember(undefined, fd2)) as { error: string }).toEqual({ error: "Enter a valid email." });

      expect(supabase.from).not.toHaveBeenCalled();
    });

    it("refuses to invite someone already a member or already invited", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock([
        { data: { name: "Jamie Plumbing" }, error: null }, // businesses select
        { data: { id: "existing-row" }, error: null }, // duplicate-email check
      ]);
      mocks.createClient.mockResolvedValue(supabase as never);

      const { inviteMember } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("name", "Dana");
      fd.set("email", "dana@example.com");
      const res = await inviteMember(undefined, fd);

      expect(res && "error" in res && res.error).toMatch(/already a member or already invited/i);
    });

    it("inserts the invite and sends the email on success", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock([
        { data: { name: "Jamie Plumbing" }, error: null }, // businesses select
        { data: null, error: null }, // duplicate-email check: none found
        { data: { id: "new-row-1" }, error: null }, // insert
      ]);
      mocks.createClient.mockResolvedValue(supabase as never);
      mocks.sendTeamInviteEmail.mockResolvedValue({ success: true } as never);

      const { inviteMember } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("name", "Dana Reyes");
      fd.set("email", "dana@example.com");
      fd.set("preset", "technician");
      const res = await inviteMember(undefined, fd);

      expect(res).toEqual({ success: true });
      expect(mocks.sendTeamInviteEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: "dana@example.com", inviteeName: "Dana Reyes" }),
      );
    });

    it("rolls back the inserted row when the invite email fails to send", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock([
        { data: { name: "Jamie Plumbing" }, error: null },
        { data: null, error: null },
        { data: { id: "new-row-1" }, error: null },
      ]);
      mocks.createClient.mockResolvedValue(supabase as never);
      mocks.sendTeamInviteEmail.mockResolvedValue({ error: "Couldn't send the invite email. Please try again." } as never);

      const { inviteMember } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("name", "Dana Reyes");
      fd.set("email", "dana@example.com");
      const res = await inviteMember(undefined, fd);

      expect(res && "error" in res).toBe(true);
      const deleteCall = supabase.consumed.find((c) => c.calls.delete);
      expect(deleteCall).toBeTruthy();
      expect(deleteCall?.calls.eq).toEqual([["id", "new-row-1"]]);
    });
  });

  describe("resendInvite / revokeInvite / removeMember", () => {
    it("resendInvite rejects a non-owner", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);

      const { resendInvite } = await import("@/lib/actions/team");
      const res = await resendInvite("member-1");

      expect(res && "error" in res && res.error).toMatch(/only the business owner/i);
    });

    it("resendInvite rotates the token and re-sends the email", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock([
        { data: { invited_email: "dana@example.com", invited_name: "Dana" }, error: null },
        { data: null, error: null }, // update
      ]);
      mocks.createClient.mockResolvedValue(supabase as never);
      mocks.sendTeamInviteEmail.mockResolvedValue({ success: true } as never);

      const { resendInvite } = await import("@/lib/actions/team");
      const res = await resendInvite("member-1");

      expect(res).toEqual({ success: true });
      const updateCall = supabase.consumed.find((c) => c.calls.update);
      const [updatePayload] = (updateCall?.calls.update?.[0] ?? []) as [{ invite_token: string }];
      expect(updatePayload.invite_token).toHaveLength(48);
    });

    it("revokeInvite deletes only an invited-status row and is owner-gated", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock([{ data: null, error: null }]);
      mocks.createClient.mockResolvedValue(supabase as never);

      const { revokeInvite } = await import("@/lib/actions/team");
      const res = await revokeInvite("member-1");

      expect(res).toEqual({ success: true });
      const deleteCall = supabase.consumed.find((c) => c.calls.delete);
      expect(deleteCall?.calls.eq).toContainEqual(["status", "invited"]);
    });

    it("removeMember never deletes an owner row", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock([{ data: null, error: null }]);
      mocks.createClient.mockResolvedValue(supabase as never);

      const { removeMember } = await import("@/lib/actions/team");
      const res = await removeMember("member-1");

      expect(res).toEqual({ success: true });
      const deleteCall = supabase.consumed.find((c) => c.calls.delete);
      expect(deleteCall?.calls.neq).toContainEqual(["role", "owner"]);
    });
  });

  describe("updateMemberPermissions", () => {
    it("rejects a non-owner", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);

      const { updateMemberPermissions } = await import("@/lib/actions/team");
      const res = await updateMemberPermissions(undefined, new FormData());

      expect(res && "error" in res && res.error).toMatch(/only the business owner/i);
    });

    it("computes and saves the matching preset for a hand-edited permission set", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock([{ data: null, error: null }]);
      mocks.createClient.mockResolvedValue(supabase as never);

      const { updateMemberPermissions } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("memberId", "member-1");
      fd.set("perm_calendar", "view");
      fd.set("perm_calendar_connections", "none");
      fd.set("perm_phone_numbers", "none");
      fd.set("perm_customers_calls", "view");
      fd.set("perm_business_knowledge", "view");
      fd.set("perm_automations", "none");
      fd.set("perm_reports", "none");
      const res = await updateMemberPermissions(undefined, fd);

      expect(res).toEqual({ success: true });
      const updateCall = supabase.consumed.find((c) => c.calls.update);
      const [payload] = (updateCall?.calls.update?.[0] ?? []) as [{ preset: string }];
      expect(payload.preset).toBe("technician");
    });
  });

  describe("getInviteByToken", () => {
    it("returns null for an unknown or already-accepted token", async () => {
      const mocks = await setup();
      const admin = makeSupabaseMock([{ data: null, error: null }]);
      mocks.createAdminClient.mockReturnValue(admin as never);

      const { getInviteByToken } = await import("@/lib/actions/team");
      expect(await getInviteByToken("bad-token")).toBeNull();
    });

    it("resolves the business name and invitee details for a valid token", async () => {
      const mocks = await setup();
      const admin = makeSupabaseMock([
        {
          data: {
            invited_name: "Dana Reyes",
            invited_email: "dana@example.com",
            business_id: "biz-1",
            businesses: { name: "Jamie Plumbing" },
          },
          error: null,
        },
      ]);
      mocks.createAdminClient.mockReturnValue(admin as never);

      const { getInviteByToken } = await import("@/lib/actions/team");
      const res = await getInviteByToken("good-token");

      expect(res).toEqual({ businessName: "Jamie Plumbing", inviteeName: "Dana Reyes", email: "dana@example.com" });
    });
  });

  describe("acceptInvite", () => {
    it("rejects a weak password before any lookup", async () => {
      const mocks = await setup();
      const admin = makeSupabaseMock([]);
      mocks.createAdminClient.mockReturnValue(admin as never);

      const { acceptInvite } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("password", "short");
      const res = await acceptInvite("tok", undefined, fd);

      expect(res && "error" in res && res.error).toMatch(/at least 8 characters/i);
      expect(admin.from).not.toHaveBeenCalled();
    });

    it("rejects a token that is missing or already used", async () => {
      const mocks = await setup();
      const admin = makeSupabaseMock([{ data: null, error: null }]);
      mocks.createAdminClient.mockReturnValue(admin as never);

      const { acceptInvite } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("password", "password1");
      const res = await acceptInvite("bad-token", undefined, fd);

      expect(res && "error" in res && res.error).toMatch(/no longer valid/i);
    });

    it("creates the invitee's own account and binds the invite row by id, then redirects", async () => {
      const mocks = await setup();
      const admin = makeSupabaseMock([
        { data: { id: "row-1", invited_name: "Dana Reyes", invited_email: "dana@example.com" }, error: null },
        { data: null, error: null }, // the update binding user_id/status
      ]);
      mocks.createAdminClient.mockReturnValue(admin as never);

      const supabase = { auth: { signUp: vi.fn().mockResolvedValue({ data: { user: { id: "user-9" }, session: {} }, error: null }) } };
      mocks.createClient.mockResolvedValue(supabase as never);

      const { acceptInvite } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("password", "password1");

      await expect(acceptInvite("good-token", undefined, fd)).rejects.toThrow("REDIRECT");

      expect(supabase.auth.signUp).toHaveBeenCalledWith(
        expect.objectContaining({ email: "dana@example.com", password: "password1" }),
      );
      const updateCall = admin.consumed.find((c) => c.calls.update);
      const [payload] = (updateCall?.calls.update?.[0] ?? []) as [{ user_id: string; status: string }];
      expect(payload).toEqual({ user_id: "user-9", status: "active", invite_token: null });

      const { redirect } = await import("next/navigation");
      expect(vi.mocked(redirect)).toHaveBeenCalledWith("/overview");
    });

    it("surfaces a clear message when the email is already registered", async () => {
      const mocks = await setup();
      const admin = makeSupabaseMock([
        { data: { id: "row-1", invited_name: "Dana Reyes", invited_email: "dana@example.com" }, error: null },
      ]);
      mocks.createAdminClient.mockReturnValue(admin as never);

      const supabase = {
        auth: { signUp: vi.fn().mockResolvedValue({ data: { user: null }, error: { message: "User already registered" } }) },
      };
      mocks.createClient.mockResolvedValue(supabase as never);

      const { acceptInvite } = await import("@/lib/actions/team");
      const fd = new FormData();
      fd.set("password", "password1");
      const res = await acceptInvite("good-token", undefined, fd);

      expect(res && "error" in res && res.error).toMatch(/sign in instead/i);
    });
  });
});
