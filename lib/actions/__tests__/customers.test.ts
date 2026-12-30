import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
// lib/sms-consent.ts starts with `import "server-only"`, which throws
// outside Next.js's own bundler — must stay mocked here too.
vi.mock("@/lib/sms-consent", () => ({
  recordSmsConsent: vi.fn().mockResolvedValue({ id: "consent-1" }),
  buildConsentText: vi.fn().mockReturnValue("consent text"),
}));

type MockResult = { data?: unknown; error?: unknown; count?: number };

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
    builder.not = vi.fn(chain);
    builder.or = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.single = vi.fn(() => Promise.resolve(result));
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  return { from };
}

const STAFF_MEMBERSHIP = {
  businessId: "11111111-1111-1111-1111-111111111111",
  businessName: "Jamie Plumbing",
  role: "staff" as const,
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

async function setup() {
  const { getCurrentMembership } = await import("@/lib/current-business");
  const { createClient } = await import("@/lib/supabase/server");
  return {
    getCurrentMembership: vi.mocked(getCurrentMembership),
    createClient: vi.mocked(createClient),
  };
}

describe("customers actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("createCustomer rejects a technician (not staff or owner)", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue({ ...STAFF_MEMBERSHIP, role: "technician" as never });

    const { createCustomer } = await import("@/lib/actions/customers");
    const res = await createCustomer({ name: "Jane", status: "lead" });

    expect(res && "error" in res && res.error).toMatch(/staff or the owner/i);
  });

  it("createCustomer rejects an empty name before touching the database", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { createCustomer } = await import("@/lib/actions/customers");
    const res = await createCustomer({ name: "   ", status: "lead" });

    expect(res && "error" in res && res.error).toMatch(/enter a name/i);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("createCustomer maps a unique-constraint violation to a clear duplicate-phone error", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([{ data: null, error: { code: "23505" } }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { createCustomer } = await import("@/lib/actions/customers");
    const res = await createCustomer({ name: "Jane", phone: "+15551234567", status: "lead" });

    expect(res && "error" in res && res.error).toMatch(/already exists/i);
  });

  it("listCustomers computes lastHeardFrom/messageCount from matching calls by phone", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      {
        data: [{ id: "c1", name: "Jane", phone: "+15551234567", email: null, status: "lead", notes: null }],
        error: null,
      },
      {
        data: [
          { from_number: "+15551234567", created_at: "2026-01-01T00:00:00Z" },
          { from_number: "+15551234567", created_at: "2026-01-03T00:00:00Z" },
        ],
        error: null,
      },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { listCustomers } = await import("@/lib/actions/customers");
    const res = await listCustomers();

    expect(Array.isArray(res)).toBe(true);
    if (Array.isArray(res)) {
      expect(res[0].messageCount).toBe(2);
      expect(res[0].lastHeardFrom).toBe("2026-01-03T00:00:00Z");
    }
  });

  it("listCustomers counts bookings matched by phone or email without double-counting either match", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      {
        data: [
          { id: "c1", name: "Jane", phone: "+15551234567", email: "jane@example.com", status: "active", notes: null },
        ],
        error: null,
      },
      { data: [], error: null }, // no calls
      {
        data: [
          // Matches both phone and email of the same appointment — must count once.
          { id: "a1", customer_phone: "+15551234567", customer_email: "jane@example.com" },
          { id: "a2", customer_phone: "+15551234567", customer_email: null },
        ],
        error: null,
      },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { listCustomers } = await import("@/lib/actions/customers");
    const res = await listCustomers();

    expect(Array.isArray(res)).toBe(true);
    if (Array.isArray(res)) {
      expect(res[0].bookingCount).toBe(2);
    }
  });

  it("getCustomerBookings returns no bookings for a customer with no phone or email on file", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([{ data: { phone: null, email: null }, error: null }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getCustomerBookings } = await import("@/lib/actions/customers");
    const res = await getCustomerBookings("cust-1");

    expect(res).toEqual([]);
  });

  it("getCustomerBookings maps appointment rows for a matched customer", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: { phone: "+15551234567", email: null }, error: null },
      {
        data: [
          {
            id: "a1",
            service: "Drain cleaning",
            location: "500 Elm St",
            starts_at: "2026-02-01T15:00:00.000Z",
            status: "confirmed",
            booked_by: "ringly",
          },
        ],
        error: null,
      },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getCustomerBookings } = await import("@/lib/actions/customers");
    const res = await getCustomerBookings("cust-1");

    expect(res).toEqual([
      {
        id: "a1",
        service: "Drain cleaning",
        location: "500 Elm St",
        startsAt: "2026-02-01T15:00:00.000Z",
        status: "confirmed",
        bookedBy: "ringly",
      },
    ]);
  });

  it("deleteCustomer rejects when the caller isn't signed in", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { deleteCustomer } = await import("@/lib/actions/customers");
    const res = await deleteCustomer("some-id");

    expect(res && "error" in res && res.error).toMatch(/not signed in/i);
  });
});
