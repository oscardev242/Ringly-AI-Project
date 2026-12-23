import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/twilio", () => ({ sendSms: vi.fn().mockResolvedValue({ sid: "sid-1" }) }));
vi.mock("@/lib/email", () => ({ sendAlertEmail: vi.fn() }));
vi.mock("@/lib/plan-limits", () => ({ getBusinessPlanId: vi.fn().mockResolvedValue("pro") }));
vi.mock("@/lib/timezone", () => ({ formatInstantInTimeZone: vi.fn().mockReturnValue({ date: "Feb 1", time: "3:00 PM" }) }));
vi.mock("@/lib/automations", () => ({
  isAutomationAllowedForPlan: vi.fn().mockReturnValue(true),
  getAutomation: vi.fn().mockResolvedValue({ enabled: true, config: { intervalsMinutes: [60], template: "Reminder" } }),
  logAutomationRun: vi.fn().mockResolvedValue({ id: "run-1", duplicate: false }),
  updateAutomationRun: vi.fn(),
  renderTemplate: vi.fn().mockReturnValue("rendered"),
  smsStatusCallbackUrl: vi.fn().mockReturnValue("https://example.com/status"),
}));
vi.mock("@/lib/sms-consent", () => ({ hasActiveConsent: vi.fn() }));

process.env.CRON_SECRET = "test-secret";

type MockResult = { data?: unknown; error?: unknown; count?: number };

function makeSupabaseMock(resultsByTable: Record<string, MockResult[]>) {
  const counters: Record<string, number> = {};
  const from = vi.fn((table: string) => {
    const queue = resultsByTable[table] ?? [];
    const idx = counters[table] ?? 0;
    counters[table] = idx + 1;
    const result = queue[idx] ?? { data: [], error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.gt = vi.fn(chain);
    builder.gte = vi.fn(chain);
    builder.lte = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    // appointments/automations queries are awaited directly (no terminal
    // .maybeSingle()/.single()) — make the builder itself thenable.
    builder.then = (resolve: (v: MockResult) => void) => resolve(result);
    return builder;
  });
  return { from } as never;
}

async function setup() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { hasActiveConsent } = await import("@/lib/sms-consent");
  const { sendSms } = await import("@/lib/twilio");
  const { updateAutomationRun } = await import("@/lib/automations");
  return {
    createAdminClient: vi.mocked(createAdminClient),
    hasActiveConsent: vi.mocked(hasActiveConsent),
    sendSms: vi.mocked(sendSms),
    updateAutomationRun: vi.mocked(updateAutomationRun),
  };
}

function getRequest() {
  return new Request("https://ringly.online/api/cron/automations", {
    headers: { authorization: "Bearer test-secret" },
  });
}

const APPOINTMENT = { id: "appt-1", customer_id: "cust-1", customer_phone: "+15551234567", starts_at: "2026-02-01T15:00:00.000Z" };

describe("GET /api/cron/automations — job reminders consent gate", () => {
  beforeEach(() => vi.clearAllMocks());

  it("skips sending a reminder when transactional consent is not active", async () => {
    const mocks = await setup();
    mocks.hasActiveConsent.mockResolvedValue(false);

    const supabase = makeSupabaseMock({
      // Queried once per enabledBusinessesFor call, in order:
      // sms_follow_up, job_reminders, post_service_follow_up, urgent_escalation.
      // enabledBusinessesFor queries "automations" only for job_reminders,
      // post_service_follow_up and urgent_escalation, in that order —
      // sms_follow_up reads from automation_runs directly instead.
      automations: [
        { data: [{ business_id: "biz-1" }], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ],
      businesses: [{ data: { name: "Jamie Plumbing", timezone: "UTC" }, error: null }],
      appointments: [{ data: [APPOINTMENT], error: null }],
      customers: [{ data: { sms_opt_out: false }, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { GET } = await import("@/app/api/cron/automations/route");
    const res = await GET(getRequest());

    expect(res.status).toBe(200);
    expect(mocks.sendSms).not.toHaveBeenCalled();
    expect(mocks.updateAutomationRun).toHaveBeenCalledWith(
      supabase,
      "run-1",
      expect.objectContaining({ status: "skipped", outcome: "no_consent" }),
    );
  });

  it("sends the reminder when transactional consent is active", async () => {
    const mocks = await setup();
    mocks.hasActiveConsent.mockResolvedValue(true);

    const supabase = makeSupabaseMock({
      // enabledBusinessesFor queries "automations" only for job_reminders,
      // post_service_follow_up and urgent_escalation, in that order —
      // sms_follow_up reads from automation_runs directly instead.
      automations: [
        { data: [{ business_id: "biz-1" }], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ],
      businesses: [{ data: { name: "Jamie Plumbing", timezone: "UTC" }, error: null }],
      appointments: [{ data: [APPOINTMENT], error: null }],
      customers: [{ data: { sms_opt_out: false }, error: null }],
      phone_connections: [{ data: { phone_number: "+15559990000" }, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { GET } = await import("@/app/api/cron/automations/route");
    const res = await GET(getRequest());

    expect(res.status).toBe(200);
    expect(mocks.sendSms).toHaveBeenCalledWith(
      expect.objectContaining({ to: "+15551234567" }),
    );
  });
});
