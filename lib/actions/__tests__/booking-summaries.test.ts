import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown };

// Mirrors the makeSupabaseMock helper in notifications.test.ts — one
// queued result per `.from()` call, in call order.
function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.limit = vi.fn(() => Promise.resolve(result));
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    return builder;
  });
  return { from };
}

const STAFF_MEMBERSHIP = {
  businessId: "11111111-1111-1111-1111-111111111111",
  businessName: "Jamie Plumbing",
  role: "staff" as const,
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

async function setup() {
  const { getCurrentMembership } = await import("@/lib/current-business");
  const { createClient } = await import("@/lib/supabase/server");
  return {
    getCurrentMembership: vi.mocked(getCurrentMembership),
    createClient: vi.mocked(createClient),
  };
}

describe("getBookingSummaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects when not signed in", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { getBookingSummaries } = await import("@/lib/actions/booking-summaries");
    const res = await getBookingSummaries();

    expect(res && "error" in res && res.error).toMatch(/not signed in/i);
  });

  it("maps rows and carries the business's own timezone, newest first", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: { timezone: "America/Chicago" }, error: null },
      {
        data: [
          {
            id: "a1",
            customer_name: "Pat Rivera",
            customer_phone: "+15551234567",
            customer_email: "pat@example.com",
            service: "Drain cleaning",
            location: "500 Elm St",
            starts_at: "2026-01-05T15:00:00.000Z",
            status: "confirmed",
            created_at: "2026-01-01T00:00:00.000Z",
          },
        ],
        error: null,
      },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getBookingSummaries } = await import("@/lib/actions/booking-summaries");
    const res = await getBookingSummaries();

    expect("error" in (res as object)).toBe(false);
    if (!("error" in (res as object))) {
      const result = res as { timeZone: string; summaries: unknown[] };
      expect(result.timeZone).toBe("America/Chicago");
      expect(result.summaries).toEqual([
        {
          id: "a1",
          customerName: "Pat Rivera",
          customerPhone: "+15551234567",
          customerEmail: "pat@example.com",
          service: "Drain cleaning",
          location: "500 Elm St",
          startsAt: "2026-01-05T15:00:00.000Z",
          status: "confirmed",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ]);
    }
  });

  it("falls back to UTC when the business row can't be read", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: null, error: null },
      { data: [], error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getBookingSummaries } = await import("@/lib/actions/booking-summaries");
    const res = await getBookingSummaries();

    expect("error" in (res as object)).toBe(false);
    if (!("error" in (res as object))) {
      expect((res as { timeZone: string }).timeZone).toBe("UTC");
    }
  });

  it("surfaces a query error instead of throwing", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: { timezone: "UTC" }, error: null },
      { data: null, error: { message: "boom" } },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getBookingSummaries } = await import("@/lib/actions/booking-summaries");
    const res = await getBookingSummaries();

    expect(res && "error" in res && res.error).toMatch(/couldn't load/i);
  });
});
