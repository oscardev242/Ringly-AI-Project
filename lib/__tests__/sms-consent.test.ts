import { beforeEach, describe, expect, it, vi } from "vitest";

// Same reasoning as lib/__tests__/booking.test.ts: sms-consent.ts starts
// with `import "server-only"`, which throws outside Next.js's own bundler.
// We want the real logic under test, so only that guard is stubbed.
vi.mock("server-only", () => ({}));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const calls: { method: string; args: unknown[] }[] = [];
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = (method: string) => (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
    builder.select = vi.fn(chain("select"));
    builder.insert = vi.fn(chain("insert"));
    builder.update = vi.fn(chain("update"));
    builder.eq = vi.fn(chain("eq"));
    builder.is = vi.fn(chain("is"));
    builder.order = vi.fn(chain("order"));
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.single = vi.fn(() => Promise.resolve(result));
    // update()/insert() chains without a terminal .select().single() in
    // revokeAllConsent — awaited directly as the final link in the chain.
    builder.then = (resolve: (v: MockResult) => void) => resolve(result);
    return builder;
  });
  return { from, calls } as unknown as { from: typeof from; calls: typeof calls };
}

const CONSENT_ROW = {
  id: "consent-1",
  customer_id: "cust-1",
  phone: "+15551234567",
  consent_type: "transactional",
  status: "granted",
  consent_given_at: "2026-01-01T00:00:00.000Z",
  consent_source: "staff_booking_form",
  consent_text: "consent text",
  consent_version: "v1",
  form_reference: null,
  revoked_at: null,
  revoked_reason: null,
  created_at: "2026-01-01T00:00:00.000Z",
};

describe("buildConsentText", () => {
  it("includes STOP/HELP, rates disclosure and links for transactional consent", async () => {
    const { buildConsentText } = await import("@/lib/sms-consent");
    const text = buildConsentText("Jamie Plumbing", "transactional");
    expect(text).toContain("Jamie Plumbing");
    expect(text).toContain("STOP");
    expect(text).toContain("HELP");
    expect(text).toContain("Message and data rates may apply");
    expect(text).toContain("not a condition of any");
    expect(text).toContain("/privacy");
    expect(text).toContain("/terms");
  });

  it("uses separate marketing wording", async () => {
    const { buildConsentText } = await import("@/lib/sms-consent");
    const text = buildConsentText("Jamie Plumbing", "marketing");
    expect(text).toContain("promotional and");
    expect(text).toContain("marketing SMS");
  });
});

describe("recordSmsConsent", () => {
  beforeEach(() => vi.clearAllMocks());

  it("inserts a new granted row when no active consent exists", async () => {
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // existing-row lookup: none
      { data: CONSENT_ROW, error: null }, // insert().select().single()
    ]);
    const { recordSmsConsent } = await import("@/lib/sms-consent");

    const result = await recordSmsConsent(supabase as never, {
      businessId: "biz-1",
      customerId: "cust-1",
      phone: "+15551234567",
      consentType: "transactional",
      consentText: "consent text",
      source: "staff_booking_form",
    });

    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.id).toBe("consent-1");
      expect(result.status).toBe("granted");
    }
  });

  it("is a no-op returning the existing row when active consent already exists", async () => {
    const supabase = makeSupabaseMock([{ data: CONSENT_ROW, error: null }]);
    const { recordSmsConsent } = await import("@/lib/sms-consent");

    const result = await recordSmsConsent(supabase as never, {
      businessId: "biz-1",
      phone: "+15551234567",
      consentType: "transactional",
      consentText: "consent text",
      source: "staff_booking_form",
    });

    expect(result).toEqual(expect.objectContaining({ id: "consent-1" }));
    // Only the existing-row lookup ran — no insert.
    expect((supabase.from as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty phone number without touching the database", async () => {
    const supabase = makeSupabaseMock([]);
    const { recordSmsConsent } = await import("@/lib/sms-consent");

    const result = await recordSmsConsent(supabase as never, {
      businessId: "biz-1",
      phone: "   ",
      consentType: "transactional",
      consentText: "consent text",
      source: "staff_booking_form",
    });

    expect(result).toEqual({ error: "A phone number is required to record SMS consent." });
    expect((supabase.from as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it("recovers the existing row on a unique-constraint race (23505) instead of failing", async () => {
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // existing-row lookup: none
      { data: null, error: { code: "23505" } }, // insert races and loses
      { data: CONSENT_ROW, error: null }, // re-fetch finds the winner's row
    ]);
    const { recordSmsConsent } = await import("@/lib/sms-consent");

    const result = await recordSmsConsent(supabase as never, {
      businessId: "biz-1",
      phone: "+15551234567",
      consentType: "transactional",
      consentText: "consent text",
      source: "staff_booking_form",
    });

    expect("error" in result).toBe(false);
    if (!("error" in result)) expect(result.id).toBe("consent-1");
  });
});

describe("hasActiveConsent", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is true when an active granted row exists", async () => {
    const supabase = makeSupabaseMock([{ data: { id: "consent-1" }, error: null }]);
    const { hasActiveConsent } = await import("@/lib/sms-consent");

    const result = await hasActiveConsent(supabase as never, {
      businessId: "biz-1",
      phone: "+15551234567",
      consentType: "transactional",
    });
    expect(result).toBe(true);
  });

  it("is false when no active row exists", async () => {
    const supabase = makeSupabaseMock([{ data: null, error: null }]);
    const { hasActiveConsent } = await import("@/lib/sms-consent");

    const result = await hasActiveConsent(supabase as never, {
      businessId: "biz-1",
      phone: "+15551234567",
      consentType: "transactional",
    });
    expect(result).toBe(false);
  });

  it("is false for an empty phone number without querying the database", async () => {
    const supabase = makeSupabaseMock([]);
    const { hasActiveConsent } = await import("@/lib/sms-consent");

    const result = await hasActiveConsent(supabase as never, {
      businessId: "biz-1",
      phone: "",
      consentType: "transactional",
    });
    expect(result).toBe(false);
    expect((supabase.from as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it("checks marketing and transactional independently", async () => {
    const supabase = makeSupabaseMock([{ data: null, error: null }]);
    const { hasActiveConsent } = await import("@/lib/sms-consent");

    await hasActiveConsent(supabase as never, {
      businessId: "biz-1",
      phone: "+15551234567",
      consentType: "marketing",
    });
    expect(supabase.calls.some((c) => c.method === "eq" && c.args[0] === "consent_type" && c.args[1] === "marketing")).toBe(
      true,
    );
  });
});

describe("revokeAllConsent", () => {
  beforeEach(() => vi.clearAllMocks());

  it("updates all active rows for the phone to revoked, regardless of consent type", async () => {
    const supabase = makeSupabaseMock([{ data: null, error: null }]);
    const { revokeAllConsent } = await import("@/lib/sms-consent");

    await revokeAllConsent(supabase as never, { businessId: "biz-1", phone: "+15551234567", reason: "Customer replied STOP" });

    expect(supabase.calls.some((c) => c.method === "update")).toBe(true);
    // No consent_type filter — STOP is a blanket opt-out across both types.
    expect(supabase.calls.some((c) => c.method === "eq" && c.args[0] === "consent_type")).toBe(false);
  });
});

describe("restoreTransactionalConsentFromStart", () => {
  beforeEach(() => vi.clearAllMocks());

  it("inserts a new transactional grant and never touches marketing", async () => {
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // existing-row lookup: none
      { data: CONSENT_ROW, error: null }, // insert().select().single()
    ]);
    const { restoreTransactionalConsentFromStart } = await import("@/lib/sms-consent");

    await restoreTransactionalConsentFromStart(supabase as never, {
      businessId: "biz-1",
      phone: "+15551234567",
      businessName: "Jamie Plumbing",
    });

    expect(supabase.calls.some((c) => c.method === "eq" && c.args[0] === "consent_type" && c.args[1] === "transactional")).toBe(
      true,
    );
    const insertCall = supabase.calls.find((c) => c.method === "insert");
    expect(insertCall?.args[0]).toMatchObject({ consent_type: "transactional", consent_source: "sms_start_reply" });
  });
});
