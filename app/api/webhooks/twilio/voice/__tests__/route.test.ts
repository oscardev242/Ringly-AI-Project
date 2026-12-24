import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/twilio", () => ({ isValidTwilioSignature: vi.fn().mockReturnValue(true) }));
vi.mock("@/lib/retell", () => ({
  registerPhoneCall: vi.fn().mockResolvedValue({ call_id: "retell-call-1", agent_version: 3, call_status: "registered" }),
}));
vi.mock("@/lib/timezone", () => ({ formatNowInTimeZone: vi.fn().mockReturnValue("2026-12-23T00:00:00") }));
vi.mock("@/lib/customers", () => ({
  findOrCreateCustomer: vi.fn().mockResolvedValue({ customerId: "cust-1", existed: false }),
}));
vi.mock("@/lib/plan-limits", () => ({
  hasReachedMonthlyMinutesCap: vi.fn().mockResolvedValue(false),
  getBusinessPlanId: vi.fn().mockResolvedValue("free"),
}));
vi.mock("@/lib/automations", () => ({
  getAutomation: vi.fn().mockResolvedValue({ enabled: false, config: {} }),
  isAutomationAllowedForPlan: vi.fn().mockReturnValue(false),
}));

type MockResult = { data?: unknown; error?: unknown };

// This route's `from()` calls, in order: calls (existingCall), phone_connections,
// retell_agents, businesses, then — only once past the ring-first branch —
// calls (insert).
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
    builder.insert = vi.fn(() => Promise.resolve(result));
    return builder;
  });
  return { from };
}

async function setup() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { registerPhoneCall } = await import("@/lib/retell");
  return {
    createAdminClient: vi.mocked(createAdminClient),
    registerPhoneCall: vi.mocked(registerPhoneCall),
  };
}

function postRequest(params: Record<string, string>) {
  const formData = new URLSearchParams(params);
  return new Request("http://localhost/api/webhooks/twilio/voice", {
    method: "POST",
    headers: { "x-twilio-signature": "sig", "Content-Type": "application/x-www-form-urlencoded" },
    body: formData.toString(),
  });
}

const PHONE_CONNECTION = { id: "conn-1", business_id: "biz-1", status: "connected", retell_agent_id: null };
const AGENT = { id: "agent-row-1", retell_agent_id: "agent_123", status: "active" };

describe("POST /api/webhooks/twilio/voice", () => {
  beforeEach(() => vi.clearAllMocks());

  it("goes straight to the AI when the business has no phone saved", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // existingCall
      { data: PHONE_CONNECTION, error: null },
      { data: AGENT, error: null },
      { data: { timezone: "UTC", phone: null }, error: null },
      { data: { id: "call-row-1" }, error: null }, // calls insert
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/twilio/voice/route");
    const res = await POST(postRequest({ To: "+18559504816", From: "+15551234567", CallSid: "CA1" }));
    const body = await res.text();

    expect(mocks.registerPhoneCall).toHaveBeenCalledTimes(1);
    expect(body).toContain('<Pause length="10"/><Dial><Sip>sip:retell-call-1@sip.retellai.com</Sip></Dial>');
  });

  it("rings the business's own phone first when one is saved, without touching the AI", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // existingCall
      { data: PHONE_CONNECTION, error: null },
      { data: AGENT, error: null },
      { data: { timezone: "UTC", phone: "+15559990000" }, error: null },
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/twilio/voice/route");
    const res = await POST(postRequest({ To: "+18559504816", From: "+15551234567", CallSid: "CA2" }));
    const body = await res.text();

    expect(mocks.registerPhoneCall).not.toHaveBeenCalled();
    expect(body).toContain('<Number>+15559990000</Number>');
    expect(body).toContain('callerId="+15551234567"');
    expect(body).toMatch(/action="[^"]+"/);
  });

  it("hangs up without touching the AI when the business answered directly", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // existingCall
      { data: PHONE_CONNECTION, error: null },
      { data: AGENT, error: null },
      { data: { timezone: "UTC", phone: "+15559990000" }, error: null },
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/twilio/voice/route");
    const res = await POST(
      postRequest({ To: "+18559504816", From: "+15551234567", CallSid: "CA3", DialCallStatus: "completed" }),
    );
    const body = await res.text();

    expect(mocks.registerPhoneCall).not.toHaveBeenCalled();
    expect(body).toContain("<Hangup/>");
  });

  it("falls back to the AI when the business didn't answer", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // existingCall
      { data: PHONE_CONNECTION, error: null },
      { data: AGENT, error: null },
      { data: { timezone: "UTC", phone: "+15559990000" }, error: null },
      { data: { id: "call-row-1" }, error: null }, // calls insert
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/twilio/voice/route");
    const res = await POST(
      postRequest({ To: "+18559504816", From: "+15551234567", CallSid: "CA4", DialCallStatus: "no-answer" }),
    );
    const body = await res.text();

    expect(mocks.registerPhoneCall).toHaveBeenCalledTimes(1);
    // No extra ring pause here — the business's own phone already rang for
    // real above, so the caller shouldn't wait through a second fake ring.
    expect(body).not.toContain("<Pause");
    expect(body).toContain("<Dial><Sip>sip:retell-call-1@sip.retellai.com</Sip></Dial>");
  });
});
