import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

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
    builder.upsert = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.limit = vi.fn(chain);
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

describe("notifications actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getNotificationPreferences fills in defaults for alert types with no saved row", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([{ data: null, error: null }]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getNotificationPreferences } = await import("@/lib/actions/notifications");
    const { ALERT_TYPES } = await import("@/lib/notification-types");
    const res = await getNotificationPreferences();

    expect("error" in (res as object)).toBe(false);
    if (!("error" in (res as object))) {
      for (const { key } of ALERT_TYPES) {
        expect(res).toHaveProperty(key);
      }
    }
  });

  it("getNotificationPreferences merges a saved row over the defaults", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(STAFF_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: { prefs: { missed_call: { email: false, text: true, push: true } } }, error: null },
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { getNotificationPreferences } = await import("@/lib/actions/notifications");
    const res = await getNotificationPreferences();

    expect(res).toMatchObject({ missed_call: { email: false, text: true, push: true } });
  });

  it("saveNotificationPreferences rejects a technician", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue({ ...STAFF_MEMBERSHIP, role: "technician" as never });

    const { saveNotificationPreferences } = await import("@/lib/actions/notifications");
    const { ALERT_TYPES } = await import("@/lib/notification-types");
    const prefs = Object.fromEntries(
      ALERT_TYPES.map((a) => [a.key, { email: true, text: false, push: false }]),
    ) as never;
    const res = await saveNotificationPreferences(prefs);

    expect(res && "error" in res && res.error).toMatch(/staff or the owner/i);
  });

  it("createNotification rejects when not signed in", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(null);

    const { createNotification } = await import("@/lib/actions/notifications");
    const res = await createNotification("missed_call", "Missed call");

    expect(res && "error" in res && res.error).toMatch(/not signed in/i);
  });
});
