import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/automations", () => ({ getAutomation: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown; count?: number };

// A chainable, thenable query builder: every chain method returns itself,
// and awaiting it at any depth (after .eq(), .gte(), .limit(),
// .maybeSingle(), etc.) resolves to the next queued result — one result
// per `.from()` call, in call order. This lets one mock serve the very
// different call shapes used across getOverviewBookingSummary,
// getAllBookings and getBookingDetail (count-only queries that resolve
// right after the last filter, and row queries that resolve after
// .order()/.limit()/.maybeSingle()/.single()).
function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    for (const method of ["select", "eq", "neq", "gte", "lt", "in", "or", "order"]) {
      builder[method] = vi.fn(chain);
    }
    builder.limit = vi.fn(() => Promise.resolve(result));
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.single = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void) => resolve(result);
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

const APPOINTMENT_ROW = {
  id: "a1",
  customer_name: "Pat Rivera",
  customer_phone: "+15551234567",
  customer_email: "pat@example.com",
  customer_id: "c1",
  service: "Drain cleaning",
  location: "500 Elm St",
  starts_at: "2026-01-05T15:00:00.000Z",
  ends_at: "2026-01-05T16:00:00.000Z",
  status: "confirmed",
  created_at: "2026-01-01T00:00:00.000Z",
  rescheduled_at: null,
  apiroc_event_id: "evt_1",
  retell_call_id: null,
};

async function setup() {
  const { getCurrentMembership } = await import("@/lib/current-business");
  const { createClient } = await import("@/lib/supabase/server");
  const { getAutomation } = await import("@/lib/automations");
  return {
    getCurrentMembership: vi.mocked(getCurrentMembership),
    createClient: vi.mocked(createClient),
    getAutomation: vi.mocked(getAutomation),
  };
}

describe("getOverviewBookingSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects when not signed in", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { getOverviewBookingSummary } = await import("@/lib/actions/booking-summaries");
    const res = await getOverviewBookingSummary();

    expect(res && "error" in res && res.error).toMatch(/not signed in/i);
  });

  it("returns stats and the next-up list with the business's own timezone", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: { timezone: "America/Chicago" }, error: null },
      { count: 3, error: null },
      { count: 9, error: null },
      { count: 6, error: null },
      { data: [APPOINTMENT_ROW], error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getOverviewBookingSummary } = await import("@/lib/actions/booking-summaries");
    const res = await getOverviewBookingSummary();

    expect("error" in (res as object)).toBe(false);
    if (!("error" in (res as object))) {
      const result = res as {
        timeZone: string;
        bookedToday: number;
        bookedThisWeek: number;
        comingUpCount: number;
        nextUp: { id: string; customerName: string | null }[];
      };
      expect(result.timeZone).toBe("America/Chicago");
      expect(result.bookedToday).toBe(3);
      expect(result.bookedThisWeek).toBe(9);
      expect(result.comingUpCount).toBe(6);
      expect(result.nextUp).toEqual([
        {
          id: "a1",
          customerName: "Pat Rivera",
          service: "Drain cleaning",
          location: "500 Elm St",
          startsAt: "2026-01-05T15:00:00.000Z",
          endsAt: "2026-01-05T16:00:00.000Z",
          status: "confirmed",
          wasRescheduled: false,
          callSummary: null,
        },
      ]);
    }
  });

  it("falls back to UTC when the business row can't be read", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: null, error: null },
      { count: 0, error: null },
      { count: 0, error: null },
      { count: 0, error: null },
      { data: [], error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getOverviewBookingSummary } = await import("@/lib/actions/booking-summaries");
    const res = await getOverviewBookingSummary();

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
      { count: 0, error: null },
      { count: 0, error: null },
      { count: 0, error: null },
      { data: null, error: { message: "boom" } },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getOverviewBookingSummary } = await import("@/lib/actions/booking-summaries");
    const res = await getOverviewBookingSummary();

    expect(res && "error" in res && res.error).toMatch(/couldn't load/i);
  });
});

describe("getAllBookings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects when not signed in", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { getAllBookings } = await import("@/lib/actions/booking-summaries");
    const res = await getAllBookings();

    expect(res && "error" in res && res.error).toMatch(/not signed in/i);
  });

  it("splits upcoming and past bookings", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const pastRow = { ...APPOINTMENT_ROW, id: "a2", status: "completed" as const };
    const supabase = makeSupabaseMock([
      { data: { timezone: "UTC" }, error: null },
      { data: [APPOINTMENT_ROW], error: null },
      { data: [pastRow], error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getAllBookings } = await import("@/lib/actions/booking-summaries");
    const res = await getAllBookings();

    expect("error" in (res as object)).toBe(false);
    if (!("error" in (res as object))) {
      const result = res as { upcoming: { id: string }[]; past: { id: string }[] };
      expect(result.upcoming).toHaveLength(1);
      expect(result.upcoming[0].id).toBe("a1");
      expect(result.past).toHaveLength(1);
      expect(result.past[0].id).toBe("a2");
    }
  });
});

describe("getBookingDetail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects when not signed in", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { getBookingDetail } = await import("@/lib/actions/booking-summaries");
    const res = await getBookingDetail("a1");

    expect(res && "error" in res && res.error).toMatch(/not signed in/i);
  });

  it("reports missing fields honestly instead of guessing", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    mocks.getAutomation.mockResolvedValue({
      type: "job_reminders",
      enabled: false,
      config: { intervalsMinutes: [] },
      updatedAt: null,
    } as never);
    const bareRow = {
      ...APPOINTMENT_ROW,
      customer_phone: null,
      customer_email: null,
      customer_id: null,
      location: null,
      retell_call_id: null,
      apiroc_event_id: null,
    };
    const supabase = makeSupabaseMock([
      { data: { timezone: "UTC", business_type: "plumbing" }, error: null },
      { data: bareRow, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getBookingDetail } = await import("@/lib/actions/booking-summaries");
    const res = await getBookingDetail("a1");

    expect("error" in (res as object)).toBe(false);
    if (!("error" in (res as object))) {
      const result = res as {
        isNewCustomer: boolean | null;
        recordingUrl: string | null;
        callSummary: string | null;
        reminderAt: string | null;
        canReschedule: boolean;
      };
      expect(result.isNewCustomer).toBeNull();
      expect(result.recordingUrl).toBeNull();
      expect(result.callSummary).toBeNull();
      expect(result.reminderAt).toBeNull();
      expect(result.canReschedule).toBe(false);
    }
  });

  it("returns an error when the booking isn't found", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: { timezone: "UTC", business_type: "plumbing" }, error: null },
      { data: null, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getBookingDetail } = await import("@/lib/actions/booking-summaries");
    const res = await getBookingDetail("missing");

    expect(res && "error" in res && res.error).toMatch(/not found/i);
  });
});
