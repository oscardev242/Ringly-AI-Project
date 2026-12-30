import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/twilio", () => ({
  isValidTwilioSignature: vi.fn().mockReturnValue(true),
  sendSms: vi.fn().mockResolvedValue({ sid: "sid-1" }),
}));
vi.mock("@/lib/automations", () => ({
  getAutomation: vi.fn().mockResolvedValue({ config: {} }),
  logAutomationRun: vi.fn().mockResolvedValue({ id: "run-1", duplicate: false }),
  updateAutomationRun: vi.fn(),
  renderTemplate: vi.fn().mockReturnValue("rendered"),
  smsStatusCallbackUrl: vi.fn().mockReturnValue("https://example.com/status"),
}));
vi.mock("@/lib/sms-consent", () => ({
  revokeAllConsent: vi.fn(),
  restoreTransactionalConsentFromStart: vi.fn(),
  hasActiveConsent: vi.fn().mockResolvedValue(true),
}));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(resultsByTable: Record<string, MockResult[]>) {
  const counters: Record<string, number> = {};
  const inserts: { table: string; payload: unknown }[] = [];
  const from = vi.fn((table: string) => {
    const queue = resultsByTable[table] ?? [];
    const idx = counters[table] ?? 0;
    counters[table] = idx + 1;
    const result = queue[idx] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.insert = vi.fn((payload: unknown) => {
      inserts.push({ table, payload });
      return builder;
    });
    builder.update = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.limit = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.single = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void) => Promise.resolve(result).then(resolve);
    return builder;
  });
  return { from, inserts } as never;
}

function postRequest(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return new Request("https://ringly.online/api/webhooks/twilio/sms", {
    method: "POST",
    headers: { "x-twilio-signature": "sig" },
    body: formData,
  });
}

async function setup() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { revokeAllConsent, restoreTransactionalConsentFromStart, hasActiveConsent } = await import("@/lib/sms-consent");
  const { sendSms } = await import("@/lib/twilio");
  return {
    createAdminClient: vi.mocked(createAdminClient),
    revokeAllConsent: vi.mocked(revokeAllConsent),
    restoreTransactionalConsentFromStart: vi.mocked(restoreTransactionalConsentFromStart),
    hasActiveConsent: vi.mocked(hasActiveConsent),
    sendSms: vi.mocked(sendSms),
  };
}

const PHONE_CONNECTION = { business_id: "biz-1" };
const BUSINESS = { name: "Jamie Plumbing", phone: "+15559990000" };
const CUSTOMER = { id: "cust-1", sms_opt_out: false };

describe("Twilio SMS webhook — STOP/START/HELP", () => {
  beforeEach(() => vi.clearAllMocks());

  it("STOP revokes all consent and sets sms_opt_out, even with no pending automation", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [{ data: CUSTOMER, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    const res = await POST(postRequest({ From: "+15551234567", To: "+15559990000", Body: "STOP" }));

    expect(mocks.revokeAllConsent).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ businessId: "biz-1", phone: "+15551234567" }),
    );
    const text = await res.text();
    expect(text).toContain("unsubscribed");
  });

  it("START restores transactional consent only, and resubscribes sms_opt_out", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [{ data: CUSTOMER, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    const res = await POST(postRequest({ From: "+15551234567", To: "+15559990000", Body: "START" }));

    expect(mocks.restoreTransactionalConsentFromStart).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ businessId: "biz-1", phone: "+15551234567" }),
    );
    const text = await res.text();
    expect(text).toContain("opted in");
    expect(text).toContain("STOP");
    expect(text).toContain("HELP");
  });

  it("HELP replies with a help message and does not touch consent", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [{ data: CUSTOMER, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    const res = await POST(postRequest({ From: "+15551234567", To: "+15559990000", Body: "HELP" }));

    const text = await res.text();
    expect(text).toContain("Jamie Plumbing");
    expect(text).toContain("STOP");
    expect(mocks.revokeAllConsent).not.toHaveBeenCalled();
    expect(mocks.restoreTransactionalConsentFromStart).not.toHaveBeenCalled();
  });

  it("rejects requests with an invalid Twilio signature", async () => {
    const twilio = await import("@/lib/twilio");
    vi.mocked(twilio.isValidTwilioSignature).mockReturnValueOnce(false);
    const mocks = await setup();
    const supabase = makeSupabaseMock({});
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    const res = await POST(postRequest({ From: "+15551234567", To: "+15559990000", Body: "STOP" }));

    expect(res.status).toBe(403);
  });
});

describe("Twilio SMS webhook — job reminder cancel reply", () => {
  beforeEach(() => vi.clearAllMocks());

  it("flags a cancel request for staff instead of cancelling the appointment", async () => {
    const mocks = await setup();
    const pendingRun = { id: "run-1", automation_type: "job_reminders", trigger_ref: "appt-1" };
    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [{ data: CUSTOMER, error: null }],
      automation_runs: [{ data: pendingRun, error: null }],
      notifications: [{ data: { id: "notif-1" }, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    const res = await POST(postRequest({ From: "+15551234567", To: "+15559990000", Body: "C" }));

    const fromMock = (supabase as unknown as { from: ReturnType<typeof vi.fn> }).from;
    expect(fromMock).toHaveBeenCalledWith("notifications");
    expect(fromMock).not.toHaveBeenCalledWith("appointments");
    const { updateAutomationRun } = await import("@/lib/automations");
    expect(vi.mocked(updateAutomationRun)).toHaveBeenCalledWith(
      supabase,
      "run-1",
      expect.objectContaining({ outcome: "cancel_requested" }),
    );
    const text = await res.text();
    expect(text).toContain("let the team know");
  });
});

describe("Twilio SMS webhook — post-service follow-up review send", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not send the review SMS when transactional consent is no longer active", async () => {
    const mocks = await setup();
    mocks.hasActiveConsent.mockResolvedValueOnce(false);
    const automations = await import("@/lib/automations");
    vi.mocked(automations.getAutomation).mockResolvedValueOnce({
      config: { reviewLink: "https://example.com/review", reviewTemplate: "Leave a review: {{review_link}}" },
    } as never);

    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [{ data: CUSTOMER, error: null }],
      automation_runs: [
        { data: { id: "run-pending", automation_type: "post_service_follow_up", trigger_ref: "appt-1" }, error: null },
      ],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    await POST(postRequest({ From: "+15551234567", To: "+15559990000", Body: "YES" }));

    expect(mocks.sendSms).not.toHaveBeenCalled();
  });
});

describe("Twilio SMS webhook — Customer Base conversation persistence", () => {
  beforeEach(() => vi.clearAllMocks());

  it("logs an inbound text from a known customer into customer_messages", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [{ data: CUSTOMER, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    await POST(postRequest({ From: "+15551234567", To: "+15559990000", Body: "Running 10 min late" }));

    const { inserts } = supabase as unknown as { inserts: { table: string; payload: unknown }[] };
    const logged = inserts.find((i) => i.table === "customer_messages");
    expect(logged?.payload).toEqual({
      business_id: "biz-1",
      customer_id: "cust-1",
      channel: "sms",
      direction: "inbound",
      body: "Running 10 min late",
      status: "received",
    });
  });

  it("auto-creates a bare lead customer for a text from an unknown number, and logs the message against it", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [
        { data: null, error: null },
        { data: { id: "cust-new", sms_opt_out: false }, error: null },
      ],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    await POST(postRequest({ From: "+15559998888", To: "+15559990000", Body: "Hi, is this Jamie Plumbing?" }));

    const { inserts } = supabase as unknown as { inserts: { table: string; payload: unknown }[] };
    const created = inserts.find((i) => i.table === "customers");
    expect(created?.payload).toEqual({ business_id: "biz-1", phone: "+15559998888", status: "lead" });
    const logged = inserts.find((i) => i.table === "customer_messages");
    expect(logged?.payload).toMatchObject({ customer_id: "cust-new", direction: "inbound", status: "received" });
  });

  it("still logs a STOP reply to the conversation history before revoking consent", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [{ data: CUSTOMER, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    await POST(postRequest({ From: "+15551234567", To: "+15559990000", Body: "STOP" }));

    const { inserts } = supabase as unknown as { inserts: { table: string; payload: unknown }[] };
    const logged = inserts.find((i) => i.table === "customer_messages");
    expect(logged?.payload).toMatchObject({ body: "STOP", direction: "inbound" });
    expect(mocks.revokeAllConsent).toHaveBeenCalled();
  });

  it("does not create a customer or log anything for an empty body (e.g. a delivery receipt ping)", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({
      phone_connections: [{ data: PHONE_CONNECTION, error: null }],
      businesses: [{ data: BUSINESS, error: null }],
      customers: [{ data: null, error: null }],
    });
    mocks.createAdminClient.mockReturnValue(supabase);

    const { POST } = await import("@/app/api/webhooks/twilio/sms/route");
    await POST(postRequest({ From: "+15559998888", To: "+15559990000", Body: "" }));

    const { inserts } = supabase as unknown as { inserts: { table: string; payload: unknown }[] };
    expect(inserts.find((i) => i.table === "customers")).toBeUndefined();
    expect(inserts.find((i) => i.table === "customer_messages")).toBeUndefined();
  });
});
