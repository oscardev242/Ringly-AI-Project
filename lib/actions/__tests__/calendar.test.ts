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
