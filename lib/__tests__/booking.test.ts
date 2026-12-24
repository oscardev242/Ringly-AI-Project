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
  getEndUserAccount: vi.fn(),
  deleteEvent: vi.fn(),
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
    builder.update = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.lt = vi.fn(chain);
    builder.gt = vi.fn(chain);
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
  const { listCalendars, createEvent, listEvents, getEndUserAccount, deleteEvent } = await import("@/lib/apiroc");
  const { findOrCreateCustomer } = await import("@/lib/customers");
  return {
    listCalendars: vi.mocked(listCalendars),
    createEvent: vi.mocked(createEvent),
    listEvents: vi.mocked(listEvents),
    getEndUserAccount: vi.mocked(getEndUserAccount),
    deleteEvent: vi.mocked(deleteEvent),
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
      { data: null, error: null }, // busy_periods check: no conflict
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
    // calendar_connections, busy_periods, appointments, notifications
    expect((supabase as { from: ReturnType<typeof vi.fn> }).from).toHaveBeenCalledTimes(4);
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
      { data: null, error: null }, // busy_periods check: no conflict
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
    // calendar_connections, busy_periods, appointments — no notification insert.
    expect((supabase as { from: ReturnType<typeof vi.fn> }).from).toHaveBeenCalledTimes(3);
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
      { data: null, error: null }, // busy_periods check: no conflict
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

  it("marks the connection as error when Apiroc fails because the account's token expired", async () => {
    const mocks = await setup();
    mocks.listCalendars.mockResolvedValue([
      { id: "cal-1", name: "Primary", isPrimary: true, readOnly: false, timeZone: "UTC" },
    ]);
    mocks.createEvent.mockRejectedValue(new Error("Apiroc POST /v1/events failed: 401 unauthorized"));
    mocks.getEndUserAccount.mockResolvedValue({
      id: "enduser-1",
      email: "owner@example.com",
      externalId: "ext-1",
      providerType: "GOOGLE",
      status: "EXPIRED",
      serverUrl: null,
    });

    const supabase = makeSupabaseMock([
      { data: CONNECTION_ROW, error: null },
      { data: null, error: null }, // busy_periods check: no conflict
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

    expect(res).toEqual({ error: "Couldn't create the appointment on the calendar. Try again." });
    expect(mocks.getEndUserAccount).toHaveBeenCalledWith("enduser-1");
    const fromMock = (supabase as unknown as { from: ReturnType<typeof vi.fn> }).from;
    const updateCall = fromMock.mock.results[2].value as { update: ReturnType<typeof vi.fn> };
    expect(updateCall.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "error" }),
    );
  });

  it("does not touch the connection's status when Apiroc fails for a transient reason", async () => {
    const mocks = await setup();
    mocks.listCalendars.mockResolvedValue([
      { id: "cal-1", name: "Primary", isPrimary: true, readOnly: false, timeZone: "UTC" },
    ]);
    mocks.createEvent.mockRejectedValue(new Error("Apiroc POST /v1/events failed: 503 unavailable"));
    mocks.getEndUserAccount.mockResolvedValue({
      id: "enduser-1",
      email: "owner@example.com",
      externalId: "ext-1",
      providerType: "GOOGLE",
      status: "ACTIVE",
      serverUrl: null,
    });

    const supabase = makeSupabaseMock([
      { data: CONNECTION_ROW, error: null },
      { data: null, error: null }, // busy_periods check: no conflict
    ]);
    const { confirmBooking } = await import("@/lib/booking");

    await confirmBooking(supabase, {
      businessId: "biz-1",
      customerName: "Jordan Lee",
      startsAt: "2026-02-01T15:00:00.000Z",
      endsAt: "2026-02-01T15:30:00.000Z",
      timeZone: "UTC",
      bookedBy: "staff",
    });

    const fromMock = (supabase as unknown as { from: ReturnType<typeof vi.fn> }).from;
    // calendar_connections lookup + busy_periods check — the account is
    // still ACTIVE, so no error-marking update should have been issued.
    expect(fromMock).toHaveBeenCalledTimes(2);
  });

  it("deletes the just-created calendar event and reports a clear error on a real double-booking", async () => {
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
      { data: null, error: null }, // busy_periods check: no conflict
      // appointments_no_overlapping_confirmed (migration 0018) rejected the
      // insert — isSlotFree's check-then-act race let two bookings through.
      { data: null, error: { code: "23P01", message: "exclusion violation" } },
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

    expect(res).toEqual({ error: "That slot was just booked by someone else. Pick another time." });
    expect(mocks.deleteEvent).toHaveBeenCalledWith("enduser-1", "cal-1", "event-1");
  });

  it("rejects a booking that overlaps a busy period, before touching the calendar provider", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: CONNECTION_ROW, error: null },
      { data: { id: "busy-1" }, error: null }, // busy_periods check: conflict found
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

    expect(res).toEqual({ error: "That time is blocked off on the schedule. Pick another time." });
    expect(mocks.listCalendars).not.toHaveBeenCalled();
    expect(mocks.createEvent).not.toHaveBeenCalled();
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
