import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/retell", () => ({ isValidRetellSignature: vi.fn() }));
vi.mock("@/lib/apiroc", () => ({ listCalendars: vi.fn() }));
vi.mock("@/lib/booking", () => ({ confirmBooking: vi.fn(), isSlotFree: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown };

// Queues one result per `.from()` call, in call order — this route's calls
// are always: calls (by retell_call_id), then [retell_agents fallback],
// then businesses, then calendar_connections.
function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.limit = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    return builder;
  });
  return { from };
}

async function setup() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { isValidRetellSignature } = await import("@/lib/retell");
  const { listCalendars } = await import("@/lib/apiroc");
  const { confirmBooking, isSlotFree } = await import("@/lib/booking");
  return {
    createAdminClient: vi.mocked(createAdminClient),
    isValidRetellSignature: vi.mocked(isValidRetellSignature),
    listCalendars: vi.mocked(listCalendars),
    confirmBooking: vi.mocked(confirmBooking),
    isSlotFree: vi.mocked(isSlotFree),
  };
}

function postRequest(body: unknown) {
  return new Request("http://localhost/api/webhooks/retell/book-appointment", {
    method: "POST",
    headers: { "x-retell-signature": "v=1,d=deadbeef" },
    body: JSON.stringify(body),
  });
}

const CALL = { call_id: "call_1", agent_id: "agent_1" };
const VALID_ARGS = {
  customer_name: "Pat Rivera",
  customer_phone: "+15551234567",
  service: "Drain cleaning",
  location: "500 Elm St",
  date: "2026-02-01",
  time: "15:00",
};

describe("POST /api/webhooks/retell/book-appointment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  it("rejects an invalid signature", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(false);

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: VALID_ARGS }));

    expect(res.status).toBe(401);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("tells the agent to take a message when the business can't be resolved", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // calls lookup
      { data: null, error: null }, // retell_agents fallback
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: VALID_ARGS }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.booked).toBe(false);
    expect(mocks.confirmBooking).not.toHaveBeenCalled();
  });

  it("asks for missing details instead of booking", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([{ data: { business_id: "biz-1", from_number: "+15550000000" }, error: null }]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: { ...VALID_ARGS, service: undefined } }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.booked).toBe(false);
    expect(body.reason).toMatch(/missing/i);
  });

  it("rejects a malformed date/time instead of guessing", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([{ data: { business_id: "biz-1", from_number: null }, error: null }]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: { ...VALID_ARGS, date: "tomorrow" } }));
    const body = await res.json();

    expect(body.booked).toBe(false);
    expect(body.reason).toMatch(/YYYY-MM-DD/);
  });

  it("refuses to book a time in the past", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: null }, error: null },
      { data: { timezone: "UTC" }, error: null },
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: { ...VALID_ARGS, date: "2025-01-01" } }));
    const body = await res.json();

    expect(body.booked).toBe(false);
    expect(body.reason).toMatch(/past/i);
  });

  it("tells the agent to take a message when no calendar is connected", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: null }, error: null },
      { data: { timezone: "UTC" }, error: null },
      { data: null, error: null }, // calendar_connections
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: VALID_ARGS }));
    const body = await res.json();

    expect(body.booked).toBe(false);
    expect(body.reason).toMatch(/no calendar connected/i);
  });

  it("declines and asks for another time when the slot is taken", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: null }, error: null },
      { data: { timezone: "UTC" }, error: null },
      { data: { id: "conn-1", apiroc_end_user_account_id: "enduser-1", status: "connected" }, error: null },
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.listCalendars.mockResolvedValue([
      { id: "cal-1", name: "Primary", isPrimary: true, readOnly: false, timeZone: "UTC" },
    ]);
    mocks.isSlotFree.mockResolvedValue(false);

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: VALID_ARGS }));
    const body = await res.json();

    expect(body.booked).toBe(false);
    expect(body.reason).toMatch(/already booked/i);
    expect(mocks.confirmBooking).not.toHaveBeenCalled();
  });

  it("books the appointment and returns a spoken confirmation when everything checks out", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: null }, error: null },
      { data: { timezone: "UTC" }, error: null },
      { data: { id: "conn-1", apiroc_end_user_account_id: "enduser-1", status: "connected" }, error: null },
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.listCalendars.mockResolvedValue([
      { id: "cal-1", name: "Primary", isPrimary: true, readOnly: false, timeZone: "UTC" },
    ]);
    mocks.isSlotFree.mockResolvedValue(true);
    mocks.confirmBooking.mockResolvedValue({ appointmentId: "appt-1", customerId: null });

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: VALID_ARGS }));
    const body = await res.json();

    expect(body).toMatchObject({ booked: true, appointment_id: "appt-1" });
    expect(body.confirmation).toMatch(/2026/);
    const [, input] = mocks.confirmBooking.mock.calls[0];
    expect(input).toMatchObject({
      businessId: "biz-1",
      customerName: "Pat Rivera",
      customerPhone: "+15551234567",
      service: "Drain cleaning",
      location: "500 Elm St",
      bookedBy: "ringly",
    });
  });

  it("pretends to book for a demo call (resolved via the agent fallback, no calls row) without touching the calendar", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // calls lookup (no row — a web test call)
      { data: { business_id: "biz-1" }, error: null }, // retell_agents fallback
      { data: { timezone: "UTC" }, error: null }, // businesses
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    const res = await POST(postRequest({ call: CALL, args: VALID_ARGS }));
    const body = await res.json();

    expect(body).toMatchObject({ booked: true, demo: true });
    expect(mocks.listCalendars).not.toHaveBeenCalled();
    expect(mocks.confirmBooking).not.toHaveBeenCalled();
  });

  it("falls back to the caller's number when the agent didn't capture one", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: "+15559998888" }, error: null },
      { data: { timezone: "UTC" }, error: null },
      { data: { id: "conn-1", apiroc_end_user_account_id: "enduser-1", status: "connected" }, error: null },
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.listCalendars.mockResolvedValue([
      { id: "cal-1", name: "Primary", isPrimary: true, readOnly: false, timeZone: "UTC" },
    ]);
    mocks.isSlotFree.mockResolvedValue(true);
    mocks.confirmBooking.mockResolvedValue({ appointmentId: "appt-2", customerId: null });

    const { POST } = await import("@/app/api/webhooks/retell/book-appointment/route");
    await POST(postRequest({ call: CALL, args: { ...VALID_ARGS, customer_phone: undefined } }));

    const [, input] = mocks.confirmBooking.mock.calls[0];
    expect(input).toMatchObject({ customerPhone: "+15559998888" });
  });
});
