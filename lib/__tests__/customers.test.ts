import { beforeEach, describe, expect, it, vi } from "vitest";

// Same reasoning as lib/__tests__/booking.test.ts: findOrCreateCustomer is
// the one thing under test here, so only the "server-only" guard is stubbed.
vi.mock("server-only", () => ({}));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.insert = vi.fn(chain);
    builder.update = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.or = vi.fn(chain);
    builder.limit = vi.fn(chain);
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.single = vi.fn(() => Promise.resolve(result));
    return builder;
  });
  return { from } as never;
}

describe("findOrCreateCustomer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("errors when given neither a phone nor an email", async () => {
    const supabase = makeSupabaseMock([]);
    const { findOrCreateCustomer } = await import("@/lib/customers");

    const res = await findOrCreateCustomer(supabase, { businessId: "biz-1" });

    expect(res).toEqual({ error: "Need a phone number or email to identify a customer." });
    expect((supabase as { from: ReturnType<typeof vi.fn> }).from).not.toHaveBeenCalled();
  });

  it("matches an existing customer by phone and leaves it unchanged when nothing new to backfill", async () => {
    const supabase = makeSupabaseMock([
      { data: { id: "cust-1", name: "Jordan Lee", phone: "+15551234567", email: null, status: "active" }, error: null },
    ]);
    const { findOrCreateCustomer } = await import("@/lib/customers");

    const res = await findOrCreateCustomer(supabase, {
      businessId: "biz-1",
      phone: "+15551234567",
    });

    expect(res).toEqual({ customerId: "cust-1", existed: true });
    // Just the find — no backfill update needed.
    expect((supabase as { from: ReturnType<typeof vi.fn> }).from).toHaveBeenCalledTimes(1);
  });

  it("backfills a missing name onto an existing customer and bumps a lead to active when markActive", async () => {
    const supabase = makeSupabaseMock([
      { data: { id: "cust-1", name: null, phone: "+15551234567", email: null, status: "lead" }, error: null },
      { data: null, error: null }, // the backfill update
    ]);
    const { findOrCreateCustomer } = await import("@/lib/customers");

    const res = await findOrCreateCustomer(supabase, {
      businessId: "biz-1",
      phone: "+15551234567",
      name: "Jordan Lee",
      markActive: true,
    });

    expect(res).toEqual({ customerId: "cust-1", existed: true });
    expect((supabase as { from: ReturnType<typeof vi.fn> }).from).toHaveBeenCalledTimes(2);
  });

  it("creates a new lead customer when no existing match is found", async () => {
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // no existing match
      { data: { id: "cust-new" }, error: null }, // insert
    ]);
    const { findOrCreateCustomer } = await import("@/lib/customers");

    const res = await findOrCreateCustomer(supabase, {
      businessId: "biz-1",
      phone: "+15559998888",
    });

    expect(res).toEqual({ customerId: "cust-new", existed: false });
  });

  it("re-fetches instead of erroring when a concurrent insert raced it to the same phone", async () => {
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // no existing match
      { data: null, error: { code: "23505" } }, // insert loses the race
      { data: { id: "cust-winner" }, error: null }, // re-fetch finds the winner
    ]);
    const { findOrCreateCustomer } = await import("@/lib/customers");

    const res = await findOrCreateCustomer(supabase, {
      businessId: "biz-1",
      phone: "+15559998888",
    });

    expect(res).toEqual({ customerId: "cust-winner", existed: true });
  });
});
