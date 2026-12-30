import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/booking", () => ({ confirmBooking: vi.fn() }));
// lib/sms-consent.ts starts with `import "server-only"`, same reasoning as
// the apiroc mock below.
vi.mock("@/lib/sms-consent", () => ({
  recordSmsConsent: vi.fn().mockResolvedValue({ id: "consent-1" }),
  buildConsentText: vi.fn().mockReturnValue("consent text"),
}));
// calendar.ts still imports other apiroc functions directly (getWeekEvents,
// connectAppleCalendar, etc.) — apiroc.ts starts with `import "server-only"`,
// which throws outside Next.js's own bundler, so it must stay mocked here
// even though bookAppointment itself no longer calls into it.
vi.mock("@/lib/apiroc", () => ({
  connectBasicAuth: vi.fn(),
  deleteEndUserAccount: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  listCalendars: vi.fn(),
  listEvents: vi.fn(),
}));
// markAppointmentCompleted pulls these in for the customer-value recompute
// — plan-limits.ts and customer-value.ts both start with `import
// "server-only"`, same reasoning as the apiroc mock above.
vi.mock("@/lib/plan-limits", () => ({
  hasReachedCalendarLimit: vi.fn(),
  getBusinessPlanId: vi.fn(),
}));
vi.mock("@/lib/automations", () => ({
  isAutomationAllowedForPlan: vi.fn(),
  getAutomation: vi.fn(),
}));
vi.mock("@/lib/customer-value", () => ({
  recomputeCustomerValueTier: vi.fn(),
}));
// calendar-connection-health.ts starts with `import "server-only"`, same
// reasoning as the apiroc mock above.
vi.mock("@/lib/calendar-connection-health", () => ({
  markConnectionErrorIfExpired: vi.fn(),
}));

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
  const { confirmBooking } = await import("@/lib/booking");
  return {
    getCurrentMembership: vi.mocked(getCurrentMembership),
    createClient: vi.mocked(createClient),
    confirmBooking: vi.mocked(confirmBooking),
  };
}

describe("bookAppointment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects when not signed in, without calling confirmBooking", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { bookAppointment } = await import("@/lib/actions/calendar");
    const res = await bookAppointment({
      customerName: "Jordan Lee",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
    });

    expect(res && "error" in res && res.error).toMatch(/not signed in/i);
    expect(mocks.confirmBooking).not.toHaveBeenCalled();
  });

  it("delegates to confirmBooking with bookedBy defaulted to staff", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    mocks.createClient.mockResolvedValue({} as never);
    mocks.confirmBooking.mockResolvedValue({ appointmentId: "appt-1", customerId: null });

    const { bookAppointment } = await import("@/lib/actions/calendar");
    const res = await bookAppointment({
      customerName: "Jordan Lee",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
    });

    expect(res).toEqual({ appointmentId: "appt-1" });
    expect(mocks.confirmBooking).toHaveBeenCalledTimes(1);
    const [, input] = mocks.confirmBooking.mock.calls[0];
    expect(input).toMatchObject({ businessId: STAFF_MEMBERSHIP.businessId, bookedBy: "staff" });
  });

  it("passes bookedBy ringly through unchanged", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    mocks.createClient.mockResolvedValue({} as never);
    mocks.confirmBooking.mockResolvedValue({ appointmentId: "appt-2", customerId: null });

    const { bookAppointment } = await import("@/lib/actions/calendar");
    await bookAppointment({
      customerName: "Pat Rivera",
      service: "Drain cleaning",
      location: "500 Elm St",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
      bookedBy: "ringly",
    });

    const [, input] = mocks.confirmBooking.mock.calls[0];
    expect(input).toMatchObject({ bookedBy: "ringly", service: "Drain cleaning", location: "500 Elm St" });
  });

  it("surfaces a confirmBooking error without throwing", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    mocks.createClient.mockResolvedValue({} as never);
    mocks.confirmBooking.mockResolvedValue({ error: "Calendar isn't connected." });

    const { bookAppointment } = await import("@/lib/actions/calendar");
    const res = await bookAppointment({
      customerName: "Jordan Lee",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
    });

    expect(res).toEqual({ error: "Calendar isn't connected." });
  });
});

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(resultsByTable: Record<string, MockResult[]>) {
  const counters: Record<string, number> = {};
  const from = vi.fn((table: string) => {
    const queue = resultsByTable[table] ?? [];
    const idx = counters[table] ?? 0;
    counters[table] = idx + 1;
    const result = queue[idx] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.insert = vi.fn(chain);
    builder.delete = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.lt = vi.fn(chain);
    builder.gt = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.limit = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.single = vi.fn(() => Promise.resolve(result));
    // A query with no .maybeSingle()/.single() call (the plain "list rows"
    // queries here) resolves off the thenable itself, same as the real
    // supabase-js query builder.
    builder.then = (resolve: (v: MockResult) => void) => resolve(result);
    return builder;
  });
  return { from } as never;
}

describe("getWeekEvents", () => {
  beforeEach(() => vi.clearAllMocks());

  it("attaches appointmentId to a staff-booked event, not just ones the AI booked", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock({
      calendar_connections: [
        { data: { id: "conn-1", apiroc_end_user_account_id: "eu-1", status: "connected" }, error: null },
      ],
      appointments: [
        {
          data: [
            { id: "appt-staff", apiroc_event_id: "evt-staff", booked_by: "staff" },
            { id: "appt-ringly", apiroc_event_id: "evt-ringly", booked_by: "ringly" },
          ],
          error: null,
        },
      ],
    });
    mocks.createClient.mockResolvedValue(supabase);

    const apiroc = await import("@/lib/apiroc");
    vi.mocked(apiroc.listCalendars).mockResolvedValue([{ id: "cal-1", isPrimary: true } as never]);
    vi.mocked(apiroc.listEvents).mockResolvedValue([
      {
        id: "evt-staff",
        title: "Check up",
        start: { dateTime: "2026-02-01T10:00:00Z" },
        end: { dateTime: "2026-02-01T10:30:00Z" },
        isCancelled: false,
      },
      {
        id: "evt-ringly",
        title: "Drain cleaning",
        start: { dateTime: "2026-02-01T11:00:00Z" },
        end: { dateTime: "2026-02-01T11:30:00Z" },
        isCancelled: false,
      },
    ] as never);

    const { getWeekEvents } = await import("@/lib/actions/calendar");
    const res = await getWeekEvents("2026-02-01T00:00:00Z", "2026-02-08T00:00:00Z", "UTC");

    expect(res).toEqual([
      expect.objectContaining({ id: "evt-staff", appointmentId: "appt-staff", bookedByRingly: false }),
      expect.objectContaining({ id: "evt-ringly", appointmentId: "appt-ringly", bookedByRingly: true }),
    ]);
  });
});

describe("busy periods", () => {
  beforeEach(() => vi.clearAllMocks());

  it("listBusyPeriods maps rows to camelCase for the signed-in business", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock({
      busy_periods: [
        {
          data: [
            { id: "busy-1", starts_at: "2026-02-01T12:00:00Z", ends_at: "2026-02-01T13:00:00Z", label: "Lunch" },
          ],
          error: null,
        },
      ],
    });
    mocks.createClient.mockResolvedValue(supabase);

    const { listBusyPeriods } = await import("@/lib/actions/calendar");
    const res = await listBusyPeriods("2026-02-01T00:00:00Z", "2026-02-08T00:00:00Z");

    expect(res).toEqual([
      { id: "busy-1", startsAt: "2026-02-01T12:00:00Z", endsAt: "2026-02-01T13:00:00Z", label: "Lunch" },
    ]);
  });

  it("listBusyPeriods rejects when not signed in", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { listBusyPeriods } = await import("@/lib/actions/calendar");
    const res = await listBusyPeriods("2026-02-01T00:00:00Z", "2026-02-08T00:00:00Z");

    expect(res).toEqual({ error: "Not signed in." });
  });

  it("createBusyPeriod rejects a technician — only staff/owner can block time", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue({ ...STAFF_MEMBERSHIP, role: "technician" as never });

    const { createBusyPeriod } = await import("@/lib/actions/calendar");
    const res = await createBusyPeriod({
      startsAt: "2026-02-01T12:00:00Z",
      endsAt: "2026-02-01T13:00:00Z",
    });

    expect(res).toEqual({ error: "Only staff and owners can block off time." });
  });

  it("createBusyPeriod rejects an end time that isn't after the start time", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);

    const { createBusyPeriod } = await import("@/lib/actions/calendar");
    const res = await createBusyPeriod({
      startsAt: "2026-02-01T13:00:00Z",
      endsAt: "2026-02-01T12:00:00Z",
    });

    expect(res).toEqual({ error: "End time must be after the start time." });
  });

  it("createBusyPeriod reports a clear error when it overlaps an existing block", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock({
      busy_periods: [
        // 23P01 = exclusion_violation — busy_periods_no_overlap (migration 0020).
        { data: null, error: { code: "23P01", message: "exclusion violation" } },
      ],
    });
    mocks.createClient.mockResolvedValue(supabase);

    const { createBusyPeriod } = await import("@/lib/actions/calendar");
    const res = await createBusyPeriod({
      startsAt: "2026-02-01T12:00:00Z",
      endsAt: "2026-02-01T13:00:00Z",
    });

    expect(res).toEqual({ error: "That overlaps a block you've already added." });
  });

  it("createBusyPeriod succeeds for staff with a valid range", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock({
      busy_periods: [{ data: { id: "busy-2" }, error: null }],
    });
    mocks.createClient.mockResolvedValue(supabase);

    const { createBusyPeriod } = await import("@/lib/actions/calendar");
    const res = await createBusyPeriod({
      startsAt: "2026-02-01T12:00:00Z",
      endsAt: "2026-02-01T13:00:00Z",
      label: "Lunch",
    });

    expect(res).toEqual({ id: "busy-2" });
  });

  it("deleteBusyPeriod scopes the delete to the signed-in business", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock({ busy_periods: [{ data: null, error: null }] });
    mocks.createClient.mockResolvedValue(supabase);

    const { deleteBusyPeriod } = await import("@/lib/actions/calendar");
    const res = await deleteBusyPeriod("busy-1");

    expect(res).toBeUndefined();
    const fromMock = (supabase as unknown as { from: ReturnType<typeof vi.fn> }).from;
    expect(fromMock).toHaveBeenCalledWith("busy_periods");
  });
});
