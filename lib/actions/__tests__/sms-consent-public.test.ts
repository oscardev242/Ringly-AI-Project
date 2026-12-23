import { beforeEach, describe, expect, it, vi } from "vitest";

// submitPublicSmsOptIn is the real, unauthenticated-visitor submission
// handler behind /sms-consent's public opt-in form. These tests prove: a
// general enquiry can be submitted without checking consent (and never
// records one); checking the box records a real consent row; invalid phone
// numbers and missing required fields are rejected before any database
// call; a second identical submission never creates a duplicate consent
// row; and an unknown business name is rejected rather than fabricated.

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/customers", () => ({ findOrCreateCustomer: vi.fn() }));
// lib/sms-consent.ts starts with `import "server-only"`, which throws
// outside Next.js's own bundler — must stay mocked here too.
vi.mock("@/lib/sms-consent", () => ({ recordSmsConsent: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(businessesResult: MockResult) {
  const from = vi.fn(() => {
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.limit = vi.fn(() => Promise.resolve(businessesResult));
    return builder;
  });
  return { from };
}

async function setup() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { findOrCreateCustomer } = await import("@/lib/customers");
  const { recordSmsConsent } = await import("@/lib/sms-consent");
  return {
    createAdminClient: vi.mocked(createAdminClient),
    findOrCreateCustomer: vi.mocked(findOrCreateCustomer),
    recordSmsConsent: vi.mocked(recordSmsConsent),
  };
}

const BUSINESS = { id: "biz-1", name: "Jamie Plumbing" };
const VALID_INPUT = {
  businessName: "Jamie Plumbing",
  customerName: "Pat Rivera",
  phone: "(555) 123-4567",
  consent: false,
};

describe("submitPublicSmsOptIn", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("submits a general enquiry without consent and never records a consent row", async () => {
    const { submitPublicSmsOptIn } = await import("../sms-consent-public");
    const mocks = await setup();
    mocks.createAdminClient.mockReturnValue(
      makeSupabaseMock({ data: [BUSINESS], error: null }) as never,
    );
    mocks.findOrCreateCustomer.mockResolvedValue({ customerId: "cust-1", existed: false });

    const result = await submitPublicSmsOptIn(VALID_INPUT);

    expect(result).toEqual({ ok: true });
    expect(mocks.findOrCreateCustomer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ businessId: "biz-1", name: "Pat Rivera" }),
    );
    expect(mocks.recordSmsConsent).not.toHaveBeenCalled();
  });

  it("records a real, timestamped consent row when the box is checked", async () => {
    const { submitPublicSmsOptIn } = await import("../sms-consent-public");
    const mocks = await setup();
    mocks.createAdminClient.mockReturnValue(
      makeSupabaseMock({ data: [BUSINESS], error: null }) as never,
    );
    mocks.findOrCreateCustomer.mockResolvedValue({ customerId: "cust-1", existed: false });
    mocks.recordSmsConsent.mockResolvedValue({
      id: "consent-1",
      customerId: "cust-1",
      phone: "+15551234567",
      consentType: "transactional",
      status: "granted",
      consentGivenAt: "2026-01-01T00:00:00.000Z",
      consentSource: "public_website_form",
      consentText: "I agree to receive SMS messages from Jamie Plumbing regarding service enquiries, missed calls, appointment confirmations, scheduling updates, job reminders and service notifications. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for assistance. Consent is not a condition of purchase.",
      consentVersion: "public-v1",
      formReference: "/sms-consent",
      revokedAt: null,
      revokedReason: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    const result = await submitPublicSmsOptIn({ ...VALID_INPUT, consent: true });

    expect(result).toEqual({ ok: true });
    expect(mocks.recordSmsConsent).toHaveBeenCalledTimes(1);
    const call = mocks.recordSmsConsent.mock.calls[0][1];
    expect(call.businessId).toBe("biz-1");
    expect(call.customerId).toBe("cust-1");
    expect(call.consentType).toBe("transactional");
    expect(call.source).toBe("public_website_form");
    expect(call.consentText).toContain("I agree to receive SMS messages from Jamie Plumbing");
    expect(call.consentText).toContain("Consent is not a condition of purchase.");
  });

  it("rejects an invalid phone number before touching the database", async () => {
    const { submitPublicSmsOptIn } = await import("../sms-consent-public");
    const mocks = await setup();

    const result = await submitPublicSmsOptIn({ ...VALID_INPUT, phone: "abc" });

    expect(result).toEqual({ error: expect.stringContaining("valid mobile phone number") });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects a missing business name before touching the database", async () => {
    const { submitPublicSmsOptIn } = await import("../sms-consent-public");
    const mocks = await setup();

    const result = await submitPublicSmsOptIn({ ...VALID_INPUT, businessName: "  " });

    expect(result).toEqual({ error: expect.stringContaining("Business name") });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects a missing customer name before touching the database", async () => {
    const { submitPublicSmsOptIn } = await import("../sms-consent-public");
    const mocks = await setup();

    const result = await submitPublicSmsOptIn({ ...VALID_INPUT, customerName: "" });

    expect(result).toEqual({ error: expect.stringContaining("Your name") });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects an empty phone number before touching the database", async () => {
    const { submitPublicSmsOptIn } = await import("../sms-consent-public");
    const mocks = await setup();

    const result = await submitPublicSmsOptIn({ ...VALID_INPUT, phone: "" });

    expect(result).toEqual({ error: expect.stringContaining("phone number is required") });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("refuses to fabricate a business — unknown business name is rejected", async () => {
    const { submitPublicSmsOptIn } = await import("../sms-consent-public");
    const mocks = await setup();
    mocks.createAdminClient.mockReturnValue(makeSupabaseMock({ data: [], error: null }) as never);

    const result = await submitPublicSmsOptIn({ ...VALID_INPUT, businessName: "Not A Real Business" });

    expect(result).toEqual({ error: expect.stringContaining("couldn't find a registered business") });
    expect(mocks.findOrCreateCustomer).not.toHaveBeenCalled();
  });

  it("never creates a second active consent row for a repeat submission (relies on recordSmsConsent's own dedupe)", async () => {
    const { submitPublicSmsOptIn } = await import("../sms-consent-public");
    const mocks = await setup();
    mocks.createAdminClient.mockReturnValue(
      makeSupabaseMock({ data: [BUSINESS], error: null }) as never,
    );
    mocks.findOrCreateCustomer.mockResolvedValue({ customerId: "cust-1", existed: true });
    // recordSmsConsent itself returns the existing row rather than erroring
    // or creating a duplicate — this just proves the action calls through
    // to it plainly and surfaces its result, trusting its own dedupe
    // (covered directly by lib/__tests__/sms-consent.test.ts).
    mocks.recordSmsConsent.mockResolvedValue({
      id: "consent-1",
      customerId: "cust-1",
      phone: "+15551234567",
      consentType: "transactional",
      status: "granted",
      consentGivenAt: "2026-01-01T00:00:00.000Z",
      consentSource: "public_website_form",
      consentText: "already recorded",
      consentVersion: "public-v1",
      formReference: "/sms-consent",
      revokedAt: null,
      revokedReason: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    const first = await submitPublicSmsOptIn({ ...VALID_INPUT, consent: true });
    const second = await submitPublicSmsOptIn({ ...VALID_INPUT, consent: true });

    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true });
    expect(mocks.recordSmsConsent).toHaveBeenCalledTimes(2);
  });
});
