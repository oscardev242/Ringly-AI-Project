import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// None of these tests make a real network call — every external boundary
// (Supabase, Twilio, Retell, Next's revalidatePath) is mocked. claimNumber
// is the real purchase path; these tests exist specifically to prove its
// safeguards fire without ever calling the real Twilio API.

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

vi.mock("@/lib/twilio", () => ({
  searchAvailablePhoneNumbers: vi.fn(),
  purchasePhoneNumber: vi.fn(),
  getNumberPricing: vi.fn(),
  DEFAULT_NUMBER_COUNTRY: "AU",
}));

class MockRetellApiError extends Error {
  status: number;
  constructor(method: string, path: string, status: number, body: string) {
    super(`Retell ${method} ${path} failed: ${status} ${body}`);
    this.status = status;
  }
}

vi.mock("@/lib/retell", () => ({
  createRetellLlm: vi.fn(),
  updateRetellLlm: vi.fn(),
  createAgent: vi.fn(),
  updateAgent: vi.fn(),
  getAgent: vi.fn(),
  deleteAgent: vi.fn(),
  deleteRetellLlm: vi.fn(),
  listVoices: vi.fn(),
  createWebCall: vi.fn(),
  transferCallTool: vi.fn(),
  RetellApiError: MockRetellApiError,
}));

vi.mock("@/lib/knowledge-text", () => ({
  buildKnowledgeFaqsText: vi.fn().mockResolvedValue(""),
}));

// A minimal stand-in for the Supabase query-builder chain: each call to
// `.from()` consumes the next queued result, regardless of which methods
// are chained before the final await — real supabase-js builders are
// "thenable" the same way (`await builder` resolves without an explicit
// `.then()`), which is what claimNumber relies on for `.update(...).eq(...)`.
type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.insert = vi.fn(chain);
    builder.update = vi.fn(chain);
    builder.delete = vi.fn(chain);
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.in = vi.fn(chain);
    builder.neq = vi.fn(chain);
    builder.single = vi.fn(() => Promise.resolve(result));
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  return { from };
}

const OWNER_MEMBERSHIP = {
  businessId: "11111111-1111-1111-1111-111111111111",
  businessName: "Jamie Plumbing",
  role: "owner" as const,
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

const VALID_NUMBER = "+61412345678";
const VALID_PRICE = 1.15;

describe("claimNumber", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.ringly.example");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function setup() {
    const { getCurrentMembership } = await import("@/lib/current-business");
    const { purchasePhoneNumber, getNumberPricing } = await import("@/lib/twilio");
    const { createClient } = await import("@/lib/supabase/server");
    return {
      getCurrentMembership: vi.mocked(getCurrentMembership),
      purchasePhoneNumber: vi.mocked(purchasePhoneNumber),
      getNumberPricing: vi.mocked(getNumberPricing),
      createClient: vi.mocked(createClient),
    };
  }

  it("refuses when the caller is not the business owner", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue({ ...OWNER_MEMBERSHIP, role: "staff" });

    const { claimNumber } = await import("@/lib/actions/phone");
    const res = await claimNumber(VALID_NUMBER, VALID_PRICE);

    expect(res?.error).toMatch(/business owner/i);
    expect(mocks.purchasePhoneNumber).not.toHaveBeenCalled();
  });

  it("rejects a number that isn't a valid AU E.164 number", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);

    const { claimNumber } = await import("@/lib/actions/phone");
    const res = await claimNumber("not-a-number", VALID_PRICE);

    expect(res?.error).toMatch(/valid phone number/i);
    expect(mocks.purchasePhoneNumber).not.toHaveBeenCalled();
  });

  it("refuses to purchase while the app's webhook URL is still localhost", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);

    const { claimNumber } = await import("@/lib/actions/phone");
    const res = await claimNumber(VALID_NUMBER, VALID_PRICE);

    expect(res?.error).toMatch(/localhost/i);
    expect(mocks.purchasePhoneNumber).not.toHaveBeenCalled();
  });

  it("refuses when the confirmed price doesn't match a fresh live quote", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    mocks.getNumberPricing.mockResolvedValue({ monthlyRental: 2.5, perMinuteInbound: 0.0085, currency: "USD" });

    const { claimNumber } = await import("@/lib/actions/phone");
    const res = await claimNumber(VALID_NUMBER, VALID_PRICE);

    expect(res?.error).toMatch(/price has changed/i);
    expect(mocks.purchasePhoneNumber).not.toHaveBeenCalled();
  });

  it("refuses a duplicate purchase when the DB lock row already exists (unique violation)", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: { plan_id: "growth" }, error: null }, // plan-limit: business plan_id lookup
      { data: null, error: null }, // plan-limit: phone_connections count
      { data: null, error: { code: "23505", message: "duplicate key" } },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    mocks.getNumberPricing.mockResolvedValue({ monthlyRental: VALID_PRICE, perMinuteInbound: 0.0085, currency: "USD" });

    const { claimNumber } = await import("@/lib/actions/phone");
    const res = await claimNumber(VALID_NUMBER, VALID_PRICE);

    expect(res?.error).toMatch(/already connected or a purchase/i);
    expect(mocks.purchasePhoneNumber).not.toHaveBeenCalled();
  });

  it("purchases successfully: calls Twilio with the real webhook URLs and records the number", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: { plan_id: "growth" }, error: null }, // plan-limit: business plan_id lookup
      { data: null, error: null }, // plan-limit: phone_connections count
      { data: { id: "lock-1" }, error: null }, // insert lock row
      { data: null, error: null }, // update to connected
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    mocks.getNumberPricing.mockResolvedValue({ monthlyRental: VALID_PRICE, perMinuteInbound: 0.0085, currency: "USD" });
    mocks.purchasePhoneNumber.mockResolvedValue({
      sid: "PN1234567890",
      phoneNumber: VALID_NUMBER,
      friendlyName: "Ringly",
    });

    const { claimNumber } = await import("@/lib/actions/phone");
    const { revalidatePath } = await import("next/cache");
    const res = await claimNumber(VALID_NUMBER, VALID_PRICE);

    expect(res).toBeUndefined();
    expect(mocks.purchasePhoneNumber).toHaveBeenCalledWith(VALID_NUMBER, {
      voiceWebhookUrl: "https://app.ringly.example/api/webhooks/twilio/voice",
      statusCallbackUrl: "https://app.ringly.example/api/webhooks/twilio/status",
      smsWebhookUrl: "https://app.ringly.example/api/webhooks/twilio/sms",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/integrations");
  });

  it("rolls back the lock row and reports an error if the Twilio purchase itself fails", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: { plan_id: "growth" }, error: null }, // plan-limit: business plan_id lookup
      { data: null, error: null }, // plan-limit: phone_connections count
      { data: { id: "lock-1" }, error: null }, // insert lock row
      { data: null, error: null }, // delete rollback
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    mocks.getNumberPricing.mockResolvedValue({ monthlyRental: VALID_PRICE, perMinuteInbound: 0.0085, currency: "USD" });
    mocks.purchasePhoneNumber.mockRejectedValue(new Error("Twilio 500"));

    const { claimNumber } = await import("@/lib/actions/phone");
    const res = await claimNumber(VALID_NUMBER, VALID_PRICE);

    expect(res?.error).toMatch(/twilio couldn't complete the purchase/i);
    expect(supabase.from).toHaveBeenCalledTimes(4);
    expect(supabase.from.mock.results[3].value.delete).toHaveBeenCalled();
  });

  it("surfaces the Twilio SID for manual recovery if saving a successful purchase fails", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock([
      { data: { plan_id: "growth" }, error: null }, // plan-limit: business plan_id lookup
      { data: null, error: null }, // plan-limit: phone_connections count
      { data: { id: "lock-1" }, error: null }, // insert lock row
      { data: null, error: { message: "db down" } }, // update fails
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    mocks.getNumberPricing.mockResolvedValue({ monthlyRental: VALID_PRICE, perMinuteInbound: 0.0085, currency: "USD" });
    mocks.purchasePhoneNumber.mockResolvedValue({
      sid: "PN1234567890",
      phoneNumber: VALID_NUMBER,
      friendlyName: "Ringly",
    });

    const { claimNumber } = await import("@/lib/actions/phone");
    const res = await claimNumber(VALID_NUMBER, VALID_PRICE);

    expect(res?.error).toMatch(/PN1234567890/);
    expect(res?.error).toMatch(/check your twilio console|contact support/i);
  });
});
