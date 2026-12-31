import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/retell", () => ({ isValidRetellSignature: vi.fn() }));
vi.mock("@/lib/customers", () => ({ findOrCreateCustomer: vi.fn() }));
// lib/automations.ts starts with `import "server-only"`, which throws
// outside Next.js's own bundler — must stay mocked here, same as
// @/lib/customers above. isAutomationAllowedForPlan's real free/growth/pro
// gating logic is covered by its own module, not re-tested here.
vi.mock("@/lib/automations", () => ({
  getAutomation: vi.fn(),
  isAutomationAllowedForPlan: vi.fn(),
}));

type MockResult = { data?: unknown; error?: unknown };

// Queues one result per `.from()` call, in call order. This route's calls
// for a real (non-demo) request are always:
// calls (resolveBusinessFromRetellCall) -> businesses (plan) ->
// business_knowledge (services) -> calls (callRowId) -> quotes (insert) ->
// notifications (insert). getAutomation/isAutomationAllowedForPlan are
// mocked separately above, not queried through supabase here.
function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.insert = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.single = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  return { from };
}

async function setup() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { isValidRetellSignature } = await import("@/lib/retell");
  const { findOrCreateCustomer } = await import("@/lib/customers");
  const { getAutomation, isAutomationAllowedForPlan } = await import("@/lib/automations");
  return {
    createAdminClient: vi.mocked(createAdminClient),
    isValidRetellSignature: vi.mocked(isValidRetellSignature),
    findOrCreateCustomer: vi.mocked(findOrCreateCustomer),
    getAutomation: vi.mocked(getAutomation),
    isAutomationAllowedForPlan: vi.mocked(isAutomationAllowedForPlan),
  };
}

function postRequest(body: unknown) {
  return new Request("http://localhost/api/webhooks/retell/request-quote", {
    method: "POST",
    headers: { "x-retell-signature": "v=1,d=deadbeef" },
    body: JSON.stringify(body),
  });
}

const CALL = { call_id: "call_1", agent_id: "agent_1" };
const ARGS = { customer_name: "Pat Rivera", service: "Drain cleaning", job_description: "Slow kitchen sink" };

describe("POST /api/webhooks/retell/request-quote", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects an invalid signature", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(false);

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: ARGS }));

    expect(res.status).toBe(401);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("declines when the business can't be resolved", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // calls lookup
      { data: null, error: null }, // retell_agents fallback
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: ARGS }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.quoted).toBe(false);
  });

  it("asks for missing details instead of quoting", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: "+15551234567", is_demo: false }, error: null },
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: { service: "Drain cleaning" } }));
    const body = await res.json();

    expect(body.quoted).toBe(false);
    expect(body.reason).toMatch(/missing/i);
  });

  it("declines when the plan doesn't include automatic quoting", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: "+15551234567", is_demo: false }, error: null }, // calls
      { data: { plan_id: "free" }, error: null }, // businesses (plan)
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.isAutomationAllowedForPlan.mockReturnValue(false);

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: ARGS }));
    const body = await res.json();

    expect(body.quoted).toBe(false);
    expect(body.reason).toMatch(/plan/i);
    expect(mocks.getAutomation).not.toHaveBeenCalled();
  });

  it("declines when automatic quoting is disabled for this business", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: "+15551234567", is_demo: false }, error: null }, // calls
      { data: { plan_id: "pro" }, error: null }, // businesses (plan)
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.isAutomationAllowedForPlan.mockReturnValue(true);
    mocks.getAutomation.mockResolvedValue({ type: "auto_quoting", enabled: false, config: {}, updatedAt: null });

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: ARGS }));
    const body = await res.json();

    expect(body.quoted).toBe(false);
    expect(body.reason).toMatch(/turned on/i);
  });

  it("prices a demo call from configured services without writing anything", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: null, is_demo: true }, error: null }, // calls
      { data: { plan_id: "pro" }, error: null }, // businesses (plan)
      { data: { services: [{ name: "Drain cleaning", from: "150", to: "250" }] }, error: null }, // business_knowledge
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.isAutomationAllowedForPlan.mockReturnValue(true);
    mocks.getAutomation.mockResolvedValue({ type: "auto_quoting", enabled: true, config: {}, updatedAt: null });

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: ARGS }));
    const body = await res.json();

    expect(body.quoted).toBe(true);
    expect(body.demo).toBe(true);
    expect(body.needs_review).toBe(false);
    expect(body.price_low).toBe(150);
    expect(body.price_high).toBe(250);
    expect(mocks.findOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("creates a ready quote when the service matches a configured price", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: "+15551234567", is_demo: false }, error: null }, // calls
      { data: { plan_id: "pro" }, error: null }, // businesses (plan)
      { data: { services: [{ name: "Drain cleaning", from: "150", to: "250" }] }, error: null }, // business_knowledge
      { data: { id: "call-row-1" }, error: null }, // callRowId
      { data: { id: "quote-1" }, error: null }, // quotes insert
      { data: null, error: null }, // notifications insert
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.isAutomationAllowedForPlan.mockReturnValue(true);
    mocks.getAutomation.mockResolvedValue({ type: "auto_quoting", enabled: true, config: {}, updatedAt: null });
    mocks.findOrCreateCustomer.mockResolvedValue({ customerId: "cust-1", existed: false });

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: ARGS }));
    const body = await res.json();

    expect(body).toMatchObject({ quoted: true, quote_id: "quote-1", needs_review: false, price_low: 150, price_high: 250 });
    expect(mocks.findOrCreateCustomer).toHaveBeenCalledWith(supabase, {
      businessId: "biz-1",
      name: "Pat Rivera",
      phone: "+15551234567",
      email: undefined,
    });
  });

  it("flags a quote for manual review when the service isn't configured — never invents a price", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: "+15551234567", is_demo: false }, error: null }, // calls
      { data: { plan_id: "pro" }, error: null }, // businesses (plan)
      { data: { services: [] }, error: null }, // business_knowledge — nothing configured
      { data: { id: "call-row-1" }, error: null }, // callRowId
      { data: { id: "quote-2" }, error: null }, // quotes insert
      { data: null, error: null }, // notifications insert
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.isAutomationAllowedForPlan.mockReturnValue(true);
    mocks.getAutomation.mockResolvedValue({ type: "auto_quoting", enabled: true, config: {}, updatedAt: null });
    mocks.findOrCreateCustomer.mockResolvedValue({ customerId: "cust-1", existed: false });

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: ARGS }));
    const body = await res.json();

    expect(body.quoted).toBe(true);
    expect(body.needs_review).toBe(true);
    expect(body.price_low).toBeNull();
    expect(body.price_high).toBeNull();
  });

  it("treats a duplicate request for the same call as already handled, not a second quote", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: "+15551234567", is_demo: false }, error: null }, // calls
      { data: { plan_id: "pro" }, error: null }, // businesses (plan)
      { data: { services: [{ name: "Drain cleaning", from: "150", to: "250" }] }, error: null }, // business_knowledge
      { data: { id: "call-row-1" }, error: null }, // callRowId
      { data: null, error: { code: "23505" } }, // quotes insert — unique violation
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.isAutomationAllowedForPlan.mockReturnValue(true);
    mocks.getAutomation.mockResolvedValue({ type: "auto_quoting", enabled: true, config: {}, updatedAt: null });
    mocks.findOrCreateCustomer.mockResolvedValue({ customerId: "cust-1", existed: false });

    const { POST } = await import("@/app/api/webhooks/retell/request-quote/route");
    const res = await POST(postRequest({ call: CALL, args: ARGS }));
    const body = await res.json();

    expect(body.quoted).toBe(true);
    expect(body.already_requested).toBe(true);
  });
});
