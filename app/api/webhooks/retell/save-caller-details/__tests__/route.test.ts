import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/retell", () => ({ isValidRetellSignature: vi.fn() }));
vi.mock("@/lib/customers", () => ({ findOrCreateCustomer: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown };

// Queues one result per `.from()` call, in call order — this route's calls
// are always: calls (by retell_call_id), then [retell_agents fallback].
function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    return builder;
  });
  return { from };
}

async function setup() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { isValidRetellSignature } = await import("@/lib/retell");
  const { findOrCreateCustomer } = await import("@/lib/customers");
  return {
    createAdminClient: vi.mocked(createAdminClient),
    isValidRetellSignature: vi.mocked(isValidRetellSignature),
    findOrCreateCustomer: vi.mocked(findOrCreateCustomer),
  };
}

function postRequest(body: unknown) {
  return new Request("http://localhost/api/webhooks/retell/save-caller-details", {
    method: "POST",
    headers: { "x-retell-signature": "v=1,d=deadbeef" },
    body: JSON.stringify(body),
  });
}

const CALL = { call_id: "call_1", agent_id: "agent_1" };

describe("POST /api/webhooks/retell/save-caller-details", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects an invalid signature", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(false);

    const { POST } = await import("@/app/api/webhooks/retell/save-caller-details/route");
    const res = await POST(postRequest({ call: CALL, args: { customer_name: "Pat Rivera" } }));

    expect(res.status).toBe(401);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("does nothing when the business can't be resolved", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // calls lookup
      { data: null, error: null }, // retell_agents fallback
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/save-caller-details/route");
    const res = await POST(postRequest({ call: CALL, args: { customer_name: "Pat Rivera" } }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.saved).toBe(false);
    expect(mocks.findOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("does nothing when neither a name nor an email was given", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([{ data: { business_id: "biz-1", from_number: "+15551234567" }, error: null }]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/save-caller-details/route");
    const res = await POST(postRequest({ call: CALL, args: {} }));
    const body = await res.json();

    expect(body.saved).toBe(false);
    expect(mocks.findOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("pretends to save without writing anything for a demo call (resolved via the agent fallback, no calls row)", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // calls lookup (no row — a web test call)
      { data: { business_id: "biz-1" }, error: null }, // retell_agents fallback
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/save-caller-details/route");
    const res = await POST(postRequest({ call: CALL, args: { customer_name: "Pat Rivera" } }));
    const body = await res.json();

    expect(body.saved).toBe(true);
    expect(body.demo).toBe(true);
    expect(mocks.findOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("does nothing when there's no caller phone number to match against (a real call, resolved via its own calls row)", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([
      { data: { business_id: "biz-1", from_number: null, is_demo: false }, error: null }, // calls lookup
    ]);
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("@/app/api/webhooks/retell/save-caller-details/route");
    const res = await POST(postRequest({ call: CALL, args: { customer_name: "Pat Rivera" } }));
    const body = await res.json();

    expect(body.saved).toBe(false);
    expect(mocks.findOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("saves the caller's name and email against their phone number", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([{ data: { business_id: "biz-1", from_number: "+15551234567" }, error: null }]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.findOrCreateCustomer.mockResolvedValue({ customerId: "cust-1", existed: false });

    const { POST } = await import("@/app/api/webhooks/retell/save-caller-details/route");
    const res = await POST(
      postRequest({ call: CALL, args: { customer_name: "Pat Rivera", customer_email: "pat@example.com" } }),
    );
    const body = await res.json();

    expect(body).toEqual({ saved: true });
    expect(mocks.findOrCreateCustomer).toHaveBeenCalledWith(supabase, {
      businessId: "biz-1",
      phone: "+15551234567",
      name: "Pat Rivera",
      email: "pat@example.com",
    });
  });

  it("surfaces a findOrCreateCustomer failure as saved: false", async () => {
    const mocks = await setup();
    mocks.isValidRetellSignature.mockReturnValue(true);
    const supabase = makeSupabaseMock([{ data: { business_id: "biz-1", from_number: "+15551234567" }, error: null }]);
    mocks.createAdminClient.mockReturnValue(supabase as never);
    mocks.findOrCreateCustomer.mockResolvedValue({ error: "Couldn't save this customer." });

    const { POST } = await import("@/app/api/webhooks/retell/save-caller-details/route");
    const res = await POST(postRequest({ call: CALL, args: { customer_name: "Pat Rivera" } }));
    const body = await res.json();

    expect(body.saved).toBe(false);
  });
});
