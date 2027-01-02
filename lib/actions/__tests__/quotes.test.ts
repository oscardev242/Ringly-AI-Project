import { beforeEach, describe, expect, it, vi } from "vitest";

// setQuotePrice/sendQuote/setQuoteResponse's job is to gate the real writes
// behind: signed-in, staff-or-owner, and (for sendQuote) a quote that's
// actually in a sendable state — these tests prove the gates fire without
// ever touching Supabase or sending a real SMS/email.

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/actions/messages", () => ({
  sendCustomerText: vi.fn(),
  sendCustomerEmail: vi.fn(),
}));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.update = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.in = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  return { from };
}

const OWNER = { businessId: "biz-1", businessName: "Acme Plumbing", role: "owner", userId: "user-1" };
const STAFF = { ...OWNER, role: "staff" };
const VIEWER = { ...OWNER, role: "viewer" };

async function setup() {
  const { getCurrentMembership } = await import("@/lib/current-business");
  const { createClient } = await import("@/lib/supabase/server");
  const { sendCustomerText, sendCustomerEmail } = await import("@/lib/actions/messages");
  return {
    getCurrentMembership: vi.mocked(getCurrentMembership),
    createClient: vi.mocked(createClient),
    sendCustomerText: vi.mocked(sendCustomerText),
    sendCustomerEmail: vi.mocked(sendCustomerEmail),
  };
}

describe("setQuotePrice", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires a signed-in user", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { setQuotePrice } = await import("@/lib/actions/quotes");
    const result = await setQuotePrice("quote-1", 100, 200);

    expect(result).toEqual({ error: "Not signed in." });
  });

  it("blocks a viewer from setting a price", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(VIEWER as never);

    const { setQuotePrice } = await import("@/lib/actions/quotes");
    const result = await setQuotePrice("quote-1", 100, 200);

    expect(result).toEqual({ error: "Only staff or the owner can manage quotes." });
  });

  it("rejects an invalid price range (high below low)", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER as never);

    const { setQuotePrice } = await import("@/lib/actions/quotes");
    const result = await setQuotePrice("quote-1", 200, 100);

    expect(result).toEqual({ error: "Enter a valid price range." });
  });

  it("saves the price and moves the quote to ready", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF as never);
    const supabase = makeSupabaseMock([{ data: [{ id: "quote-1" }], error: null }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { setQuotePrice } = await import("@/lib/actions/quotes");
    const result = await setQuotePrice("quote-1", 100, 200);

    expect(result).toEqual({ success: true });
  });

  it("refuses to report success when the quote wasn't actually awaiting a price (e.g. already priced)", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF as never);
    // The update's own `status = 'needs_review'` filter matched no row —
    // PostgREST returns an empty array, not an error, for that.
    const supabase = makeSupabaseMock([{ data: [], error: null }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { setQuotePrice } = await import("@/lib/actions/quotes");
    const result = await setQuotePrice("quote-1", 100, 200);

    expect(result).toEqual({ error: "This quote isn't awaiting a price anymore. Refresh to see its current status." });
  });
});

describe("sendQuote", () => {
  beforeEach(() => vi.clearAllMocks());

  it("refuses to send a quote that still needs review", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER as never);
    const supabase = makeSupabaseMock([
      { data: { id: "quote-1", customer_id: "cust-1", customer_phone: "+15551234567", customer_email: null, service: "Drain cleaning", job_description: null, price_low: null, price_high: null, status: "needs_review" }, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { sendQuote } = await import("@/lib/actions/quotes");
    const result = await sendQuote("quote-1");

    expect(result).toEqual({ error: "Set a price for this quote before sending it." });
    expect(mocks.sendCustomerText).not.toHaveBeenCalled();
  });

  it("refuses to send a quote that was already sent", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER as never);
    const supabase = makeSupabaseMock([
      { data: { id: "quote-1", customer_id: "cust-1", customer_phone: "+15551234567", customer_email: null, service: "Drain cleaning", job_description: null, price_low: 150, price_high: 250, status: "sent" }, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { sendQuote } = await import("@/lib/actions/quotes");
    const result = await sendQuote("quote-1");

    expect(result).toEqual({ error: "This quote has already been sent." });
  });

  it("sends a ready quote by text and marks it sent", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER as never);
    const supabase = makeSupabaseMock([
      { data: { id: "quote-1", customer_id: "cust-1", customer_phone: "+15551234567", customer_email: null, service: "Drain cleaning", job_description: "Slow sink", price_low: 150, price_high: 250, status: "ready" }, error: null },
      { data: [{ id: "quote-1" }], error: null }, // status update
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.sendCustomerText.mockResolvedValue({ success: true });

    const { sendQuote } = await import("@/lib/actions/quotes");
    const result = await sendQuote("quote-1");

    expect(result).toEqual({ success: true });
    expect(mocks.sendCustomerText).toHaveBeenCalledWith("cust-1", expect.stringContaining("A$150 to A$250"));
    expect(mocks.sendCustomerEmail).not.toHaveBeenCalled();
  });

  it("never reports a quote as sent when the text actually went out but the status update silently affected no row", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER as never);
    const supabase = makeSupabaseMock([
      { data: { id: "quote-1", customer_id: "cust-1", customer_phone: "+15551234567", customer_email: null, service: "Drain cleaning", job_description: null, price_low: 150, price_high: 250, status: "ready" }, error: null },
      { data: [], error: null }, // status update matched nothing
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.sendCustomerText.mockResolvedValue({ success: true });

    const { sendQuote } = await import("@/lib/actions/quotes");
    const result = await sendQuote("quote-1");

    expect(result).toEqual({ error: "Sent the quote, but couldn't update its status here. Refresh to check." });
  });

  it("surfaces a failed send instead of marking the quote sent", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER as never);
    const supabase = makeSupabaseMock([
      { data: { id: "quote-1", customer_id: "cust-1", customer_phone: "+15551234567", customer_email: null, service: "Drain cleaning", job_description: null, price_low: 150, price_high: 250, status: "ready" }, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.sendCustomerText.mockResolvedValue({ error: "This customer hasn't agreed to receive texts yet.", code: "no_consent" });

    const { sendQuote } = await import("@/lib/actions/quotes");
    const result = await sendQuote("quote-1");

    expect(result).toEqual({ error: "This customer hasn't agreed to receive texts yet." });
  });
});

describe("setQuoteResponse", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires a signed-in user", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { setQuoteResponse } = await import("@/lib/actions/quotes");
    const result = await setQuoteResponse("quote-1", true);

    expect(result).toEqual({ error: "Not signed in." });
  });

  it("marks a sent quote accepted", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF as never);
    const supabase = makeSupabaseMock([{ data: [{ id: "quote-1" }], error: null }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { setQuoteResponse } = await import("@/lib/actions/quotes");
    const result = await setQuoteResponse("quote-1", true);

    expect(result).toEqual({ success: true });
  });

  it("never reports success for a quote that isn't actually awaiting a response (not sent, or already answered)", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF as never);
    // The `.in("status", ["sent", "delivered"])` filter matched nothing —
    // e.g. the quote is still "ready" or was already "accepted".
    const supabase = makeSupabaseMock([{ data: [], error: null }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { setQuoteResponse } = await import("@/lib/actions/quotes");
    const result = await setQuoteResponse("quote-1", true);

    expect(result).toEqual({
      error: "This quote isn't awaiting a response — it may have already been marked, or hasn't been sent yet.",
    });
  });
});
