import { beforeEach, describe, expect, it, vi } from "vitest";

// booking.ts (and apiroc.ts) start with `import "server-only"`, which
// throws unless resolved through the `react-server` export condition that
// only Next.js's own bundler sets — every other lib/*.ts test in this repo
// avoids the real module entirely via vi.mock. Here we actually want
// confirmBooking's real logic under test, so the "server-only" guard itself
// is the one thing stubbed out; lib/apiroc's Apiroc calls are still mocked.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/apiroc", () => ({
  createEvent: vi.fn(),
  listCalendars: vi.fn(),
  listEvents: vi.fn(),
}));
vi.mock("@/lib/customers", () => ({
  findOrCreateCustomer: vi.fn().mockResolvedValue({ customerId: "cust-1" }),
}));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.insert = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.limit = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.single = vi.fn(() => Promise.resolve(result));
    return builder;
  });
  return { from } as never;
}

const CONNECTION_ROW = { id: "conn-1", apiroc_end_user_account_id: "enduser-1", status: "connected" };

async function setup() {
  const { listCalendars, createEvent, listEvents } = await import("@/lib/apiroc");
  const { findOrCreateCustomer } = await import("@/lib/customers");
  return {
    listCalendars: vi.mocked(listCalendars),
    createEvent: vi.mocked(createEvent),
    listEvents: vi.mocked(listEvents),
    findOrCreateCustomer: vi.mocked(findOrCreateCustomer),
  };
}

describe("confirmBooking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("errors when no calendar is connected", async () => {
    const supabase = makeSupabaseMock([{ data: null, error: null }]);
    const { confirmBooking } = await import("@/lib/booking");

    const res = await confirmBooking(supabase, {
      businessId: "biz-1",
      customerName: "Pat Rivera",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
      bookedBy: "ringly",
    });

    expect(res).toEqual({ error: "Calendar isn't connected." });
  });

  it("creates the calendar event, saves the appointment, and notifies for a ringly booking", async () => {
    const mocks = await setup();
    mocks.listCalendars.mockResolvedValue([
      { id: "cal-1", name: "Primary", isPrimary: true, readOnly: false, timeZone: "UTC" },
    ]);
    mocks.createEvent.mockResolvedValue({
      id: "event-1",
      title: "Pat Rivera",
      start: { dateTime: "2026-02-01T15:00:00.000Z", timeZone: "UTC" },
      end: { dateTime: "2026-02-01T15:30:00.000Z", timeZone: "UTC" },
      isCancelled: false,
    });

    const supabase = makeSupabaseMock([
      { data: CONNECTION_ROW, error: null },
      { data: { id: "appt-1" }, error: null },
      { data: null, error: null }, // notification insert
    ]);
    const { confirmBooking } = await import("@/lib/booking");

    const res = await confirmBooking(supabase, {
      businessId: "biz-1",
      customerName: "Pat Rivera",
      service: "Drain cleaning",
      location: "500 Elm St",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
      bookedBy: "ringly",
    });

    expect(res).toEqual({ appointmentId: "appt-1", customerId: "cust-1" });
    // calendar_connections, appointments, notifications
    expect((supabase as { from: ReturnType<typeof vi.fn> }).from).toHaveBeenCalledTimes(3);
  });

  it("does not insert a notification for a staff booking", async () => {
    const mocks = await setup();
    mocks.listCalendars.mockResolvedValue([
      { id: "cal-1", name: "Primary", isPrimary: true, readOnly: false, timeZone: "UTC" },
    ]);
    mocks.createEvent.mockResolvedValue({
      id: "event-1",
      title: "Jordan Lee",
      start: { dateTime: "2026-02-01T15:00:00.000Z", timeZone: "UTC" },
      end: { dateTime: "2026-02-01T15:30:00.000Z", timeZone: "UTC" },
      isCancelled: false,
    });

    const supabase = makeSupabaseMock([
      { data: CONNECTION_ROW, error: null },
      { data: { id: "appt-2" }, error: null },
    ]);
    const { confirmBooking } = await import("@/lib/booking");

    const res = await confirmBooking(supabase, {
      businessId: "biz-1",
      customerName: "Jordan Lee",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
      bookedBy: "staff",
    });

    expect(res).toEqual({ appointmentId: "appt-2", customerId: "cust-1" });
    // Only calendar_connections + appointments — no notification insert.
    expect((supabase as { from: ReturnType<typeof vi.fn> }).from).toHaveBeenCalledTimes(2);
  });

  it("finds or creates the customer with markActive, for both staff and ringly bookings", async () => {
    const mocks = await setup();
    mocks.listCalendars.mockResolvedValue([
      { id: "cal-1", name: "Primary", isPrimary: true, readOnly: false, timeZone: "UTC" },
    ]);
    mocks.createEvent.mockResolvedValue({
      id: "event-1",
      title: "Jordan Lee",
      start: { dateTime: "2026-02-01T15:00:00.000Z", timeZone: "UTC" },
      end: { dateTime: "2026-02-01T15:30:00.000Z", timeZone: "UTC" },
      isCancelled: false,
    });

    const supabase = makeSupabaseMock([
      { data: CONNECTION_ROW, error: null },
      { data: { id: "appt-3" }, error: null },
    ]);
    const { confirmBooking } = await import("@/lib/booking");

    await confirmBooking(supabase, {
      businessId: "biz-1",
      customerName: "Jordan Lee",
      customerPhone: "+15551234567",
      customerEmail: "jordan@example.com",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
      bookedBy: "staff",
    });

    expect(mocks.findOrCreateCustomer).toHaveBeenCalledWith(supabase, {
      businessId: "biz-1",
      phone: "+15551234567",
      email: "jordan@example.com",
      name: "Jordan Lee",
      markActive: true,
    });
  });
});

describe("isSlotFree", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("is true when no events overlap", async () => {
    const mocks = await setup();
    mocks.listEvents.mockResolvedValue([]);
    const { isSlotFree } = await import("@/lib/booking");

    const free = await isSlotFree("enduser-1", "cal-1", "2026-02-01T15:00:00.000Z", "2026-02-01T15:30:00.000Z", "UTC");
    expect(free).toBe(true);
  });

  it("is false when a non-cancelled event overlaps", async () => {
    const mocks = await setup();
    mocks.listEvents.mockResolvedValue([
      {
        id: "e1",
        title: "Busy",
        start: { dateTime: "2026-02-01T15:00:00.000Z", timeZone: "UTC" },
        end: { dateTime: "2026-02-01T15:30:00.000Z", timeZone: "UTC" },
        isCancelled: false,
      },
    ]);
    const { isSlotFree } = await import("@/lib/booking");

    const free = await isSlotFree("enduser-1", "cal-1", "2026-02-01T15:00:00.000Z", "2026-02-01T15:30:00.000Z", "UTC");
    expect(free).toBe(false);
  });

  it("ignores cancelled events", async () => {
    const mocks = await setup();
    mocks.listEvents.mockResolvedValue([
      {
        id: "e1",
        title: "Busy",
        start: { dateTime: "2026-02-01T15:00:00.000Z", timeZone: "UTC" },
        end: { dateTime: "2026-02-01T15:30:00.000Z", timeZone: "UTC" },
        isCancelled: true,
      },
    ]);
    const { isSlotFree } = await import("@/lib/booking");

    const free = await isSlotFree("enduser-1", "cal-1", "2026-02-01T15:00:00.000Z", "2026-02-01T15:30:00.000Z", "UTC");
    expect(free).toBe(true);
  });
});
