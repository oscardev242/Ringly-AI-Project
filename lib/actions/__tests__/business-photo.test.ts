import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const removeCalls: string[][] = [];
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.update = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  const storage = {
    from: vi.fn(() => ({
      remove: vi.fn((paths: string[]) => {
        removeCalls.push(paths);
        return Promise.resolve({ data: null, error: null });
      }),
    })),
  };
  return { from, storage, removeCalls };
}

const OWNER_MEMBERSHIP = {
  businessId: "biz-1",
  businessName: "Jamie Plumbing",
  role: "owner" as const,
  firstName: "Jamie",
  userId: "user-1",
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
  return { getCurrentMembership: vi.mocked(getCurrentMembership), createClient: vi.mocked(createClient) };
}

describe("business photo actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("setBusinessPhoto rejects a non-owner", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);

    const { setBusinessPhoto } = await import("@/lib/actions/business-photo");
    const res = await setBusinessPhoto("biz-1/photo-1.jpg");

    expect(res && "error" in res && res.error).toMatch(/only the business owner/i);
  });

  it("setBusinessPhoto saves the new path and deletes the previous object", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: { photo_path: "biz-1/photo-old.jpg" }, error: null },
      { data: null, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { setBusinessPhoto } = await import("@/lib/actions/business-photo");
    const res = await setBusinessPhoto("biz-1/photo-new.jpg");

    expect(res).toEqual({ success: true });
    expect(supabase.removeCalls).toEqual([["biz-1/photo-old.jpg"]]);
  });

  it("setBusinessPhoto does not touch storage when there was no previous photo", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    const supabase = makeSupabaseMock([{ data: { photo_path: null }, error: null }, { data: null, error: null }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { setBusinessPhoto } = await import("@/lib/actions/business-photo");
    await setBusinessPhoto("biz-1/photo-new.jpg");

    expect(supabase.removeCalls).toEqual([]);
  });

  it("removeBusinessPhoto rejects a non-owner", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);

    const { removeBusinessPhoto } = await import("@/lib/actions/business-photo");
    const res = await removeBusinessPhoto();

    expect(res && "error" in res && res.error).toMatch(/only the business owner/i);
  });

  it("removeBusinessPhoto clears the path and deletes the stored object", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    const supabase = makeSupabaseMock([{ data: { photo_path: "biz-1/photo-old.jpg" }, error: null }, { data: null, error: null }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { removeBusinessPhoto } = await import("@/lib/actions/business-photo");
    const res = await removeBusinessPhoto();

    expect(res).toEqual({ success: true });
    expect(supabase.removeCalls).toEqual([["biz-1/photo-old.jpg"]]);
  });
});
