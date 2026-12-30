import { beforeEach, describe, expect, it, vi } from "vitest";

// checkForwardingVerified must never report verified without a real `calls`
// row found after forwarding_requested_at — these tests exist specifically
// to prove that safeguard, not to exercise real Supabase/Twilio.

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.insert = vi.fn(chain);
    builder.update = vi.fn(chain);
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.gte = vi.fn(chain);
    builder.limit = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  return { from };
}

const MEMBERSHIP = {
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

describe("checkForwardingVerified", () => {
  beforeEach(() => vi.clearAllMocks());

  async function setup() {
    const { getCurrentMembership } = await import("@/lib/current-business");
    const { createClient } = await import("@/lib/supabase/server");
    return { getCurrentMembership: vi.mocked(getCurrentMembership), createClient: vi.mocked(createClient) };
  }

  it("reports not verified when no call has been detected yet", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(MEMBERSHIP);
    const supabase = makeSupabaseMock([
      {
        data: {
          id: "pc-1",
          forwarding_requested_at: "2026-01-01T00:00:00Z",
          forwarding_verified_at: null,
        },
        error: null,
      },
      { data: null, error: null }, // no matching calls row
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { checkForwardingVerified } = await import("@/lib/actions/phone-forwarding");
    const res = await checkForwardingVerified("pc-1");

    expect(res).toEqual({ verified: false });
  });

  it("refuses to check before forwarding setup was ever started", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: { id: "pc-1", forwarding_requested_at: null, forwarding_verified_at: null }, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { checkForwardingVerified } = await import("@/lib/actions/phone-forwarding");
    const res = await checkForwardingVerified("pc-1");

    expect("error" in res && res.error).toMatch(/start forwarding setup/i);
  });

  it("marks verified only once a real calls row is found after the request time", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(MEMBERSHIP);
    const supabase = makeSupabaseMock([
      {
        data: {
          id: "pc-1",
          forwarding_requested_at: "2026-01-01T00:00:00Z",
          forwarding_verified_at: null,
        },
        error: null,
      },
      { data: { id: "call-1" }, error: null }, // a real inbound call was found
      { data: null, error: null }, // update to verified
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { checkForwardingVerified } = await import("@/lib/actions/phone-forwarding");
    const res = await checkForwardingVerified("pc-1");

    expect(res).toEqual({ verified: true });
  });

  it("short-circuits to verified without re-querying calls if already verified", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(MEMBERSHIP);
    const supabase = makeSupabaseMock([
      {
        data: {
          id: "pc-1",
          forwarding_requested_at: "2026-01-01T00:00:00Z",
          forwarding_verified_at: "2026-01-02T00:00:00Z",
        },
        error: null,
      },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { checkForwardingVerified } = await import("@/lib/actions/phone-forwarding");
    const res = await checkForwardingVerified("pc-1");

    expect(res).toEqual({ verified: true });
    expect(supabase.from).toHaveBeenCalledTimes(1);
  });
});
