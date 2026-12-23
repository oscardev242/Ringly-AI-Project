import { beforeEach, describe, expect, it, vi } from "vitest";

// submitVerification's job is to gate a real Twilio submission behind:
// owner-only, toll-free-only, connected-only, and no duplicate pending
// submissions. These tests prove the gates fire without ever calling Twilio.

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/twilio", () => ({
  submitTollFreeVerification: vi.fn(),
  getTollFreeVerificationStatus: vi.fn(),
}));
// lib/sms-consent.ts starts with `import "server-only"`, which throws
// outside Next.js's own bundler — must stay mocked here too.
vi.mock("@/lib/sms-consent", () => ({
  buildConsentText: vi.fn().mockReturnValue("consent text"),
}));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.insert = vi.fn(chain);
    builder.update = vi.fn(chain);
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  return { from };
}

const OWNER = {
  businessId: "11111111-1111-1111-1111-111111111111",
  businessName: "Jamie Plumbing",
  role: "owner" as const,
  firstName: "Jamie",
  timezone: "UTC",
};

const VALID_INPUT = {
  businessName: "Jamie Plumbing LLC",
  businessStreetAddress: "1 Main St",
  businessCity: "Springfield",
  businessStateRegion: "IL",
  businessPostalCode: "62701",
  website: "https://jamieplumbing.example",
  useCaseSummary: "Appointment reminders and follow-ups",
  contactFirstName: "Jamie",
  contactLastName: "Smith",
  contactEmail: "jamie@jamieplumbing.example",
  contactPhone: "+12175551234",
};

describe("submitVerification", () => {
  beforeEach(() => vi.clearAllMocks());

  async function setup() {
    const { getCurrentMembership } = await import("@/lib/current-business");
    const { createClient } = await import("@/lib/supabase/server");
    const { submitTollFreeVerification } = await import("@/lib/twilio");
    return {
      getCurrentMembership: vi.mocked(getCurrentMembership),
      createClient: vi.mocked(createClient),
      submitTollFreeVerification: vi.mocked(submitTollFreeVerification),
    };
  }

  it("refuses when the caller is not the business owner", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue({ ...OWNER, role: "staff" });

    const { submitVerification } = await import("@/lib/actions/toll-free-verification");
    const res = await submitVerification("pc-1", VALID_INPUT);

    expect(res?.error).toMatch(/business owner/i);
    expect(mocks.submitTollFreeVerification).not.toHaveBeenCalled();
  });

  it("rejects missing required fields before touching the database", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER);

    const { submitVerification } = await import("@/lib/actions/toll-free-verification");
    const res = await submitVerification("pc-1", { ...VALID_INPUT, businessName: "" });

    expect(res?.error).toMatch(/missing required field/i);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("refuses a local (non toll-free) number", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER);
    const supabase = makeSupabaseMock([
      { data: { id: "pc-1", twilio_phone_number_sid: "PN1", number_type: "local", status: "connected" }, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { submitVerification } = await import("@/lib/actions/toll-free-verification");
    const res = await submitVerification("pc-1", VALID_INPUT);

    expect(res?.error).toMatch(/toll-free numbers/i);
    expect(mocks.submitTollFreeVerification).not.toHaveBeenCalled();
  });

  it("refuses a duplicate submission while one is already pending", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER);
    const supabase = makeSupabaseMock([
      { data: { id: "pc-1", twilio_phone_number_sid: "PN1", number_type: "tollfree", status: "connected" }, error: null },
      { data: { id: "v-1", status: "pending" }, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { submitVerification } = await import("@/lib/actions/toll-free-verification");
    const res = await submitVerification("pc-1", VALID_INPUT);

    expect(res?.error).toMatch(/already pending review/i);
    expect(mocks.submitTollFreeVerification).not.toHaveBeenCalled();
  });

  it("refuses resubmission once already approved", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER);
    const supabase = makeSupabaseMock([
      { data: { id: "pc-1", twilio_phone_number_sid: "PN1", number_type: "tollfree", status: "connected" }, error: null },
      { data: { id: "v-1", status: "approved" }, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { submitVerification } = await import("@/lib/actions/toll-free-verification");
    const res = await submitVerification("pc-1", VALID_INPUT);

    expect(res?.error).toMatch(/already approved/i);
    expect(mocks.submitTollFreeVerification).not.toHaveBeenCalled();
  });

  it("submits to Twilio and records the row when every gate passes", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER);
    const supabase = makeSupabaseMock([
      { data: { id: "pc-1", twilio_phone_number_sid: "PN1", number_type: "tollfree", status: "connected" }, error: null },
      { data: null, error: null }, // no existing verification row
      { data: null, error: null }, // insert
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.submitTollFreeVerification.mockResolvedValue({ sid: "HH123", status: "pending", rejectionReason: null });

    const { submitVerification } = await import("@/lib/actions/toll-free-verification");
    const res = await submitVerification("pc-1", VALID_INPUT);

    expect(res).toBeUndefined();
    expect(mocks.submitTollFreeVerification).toHaveBeenCalledWith(
      expect.objectContaining({ tollFreePhoneNumberSid: "PN1", businessName: VALID_INPUT.businessName }),
    );
  });
});
