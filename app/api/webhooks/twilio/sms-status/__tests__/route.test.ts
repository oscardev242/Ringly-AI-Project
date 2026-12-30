import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/twilio", () => ({ isValidTwilioSignature: vi.fn().mockReturnValue(true) }));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(resultsByTable: Record<string, MockResult[]>) {
  const counters: Record<string, number> = {};
  const updates: { table: string; payload: unknown; eqs: unknown[][] }[] = [];
  const from = vi.fn((table: string) => {
    const queue = resultsByTable[table] ?? [];
    const idx = counters[table] ?? 0;
    counters[table] = idx + 1;
    const result = queue[idx] ?? { data: null, error: null };
    const eqs: unknown[][] = [];
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.select = vi.fn(chain);
    builder.update = vi.fn((payload: unknown) => {
      updates.push({ table, payload, eqs });
      return builder;
    });
    builder.eq = vi.fn((...args: unknown[]) => {
      eqs.push(args);
      return builder;
    });
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void) => Promise.resolve(result).then(resolve);
    return builder;
  });
  return { from, updates };
}

function postRequest(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return new Request("https://ringly.online/api/webhooks/twilio/sms-status", {
    method: "POST",
    headers: { "x-twilio-signature": "sig" },
    body: formData,
  });
}

async function setup() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  return { createAdminClient: vi.mocked(createAdminClient) };
}

describe("Twilio SMS status webhook", () => {
  beforeEach(() => vi.clearAllMocks());

  it("marks a Customer Base text delivered by provider_message_id, with no matching automation run", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({ automation_runs: [{ data: null, error: null }] });
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("../route");
    const res = await POST(postRequest({ MessageSid: "SM123", MessageStatus: "delivered" }));

    expect(res.status).toBe(204);
    const update = supabase.updates.find((u) => u.table === "customer_messages");
    expect(update?.payload).toEqual({ status: "delivered" });
    expect(update?.eqs).toContainEqual(["provider_message_id", "SM123"]);
  });

  it("marks a Customer Base text failed on an undelivered status, with the Twilio reason recorded", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({ automation_runs: [{ data: null, error: null }] });
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("../route");
    await POST(postRequest({ MessageSid: "SM456", MessageStatus: "undelivered" }));

    const update = supabase.updates.find((u) => u.table === "customer_messages");
    expect(update?.payload).toEqual({ status: "failed", error: "Twilio: undelivered" });
  });

  it("still updates the matching automation run when one exists, alongside customer_messages", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({ automation_runs: [{ data: { id: "run-1", status: "sent" }, error: null }] });
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("../route");
    await POST(postRequest({ MessageSid: "SM789", MessageStatus: "delivered" }));

    const runUpdate = supabase.updates.find((u) => u.table === "automation_runs");
    expect(runUpdate?.payload).toEqual({ outcome: "delivered" });
    const messageUpdate = supabase.updates.find((u) => u.table === "customer_messages");
    expect(messageUpdate?.payload).toEqual({ status: "delivered" });
  });

  it("ignores a request missing MessageSid or MessageStatus", async () => {
    const mocks = await setup();
    const supabase = makeSupabaseMock({});
    mocks.createAdminClient.mockReturnValue(supabase as never);

    const { POST } = await import("../route");
    const res = await POST(postRequest({ MessageSid: "SM1" }));

    expect(res.status).toBe(204);
    expect(supabase.updates).toEqual([]);
  });
});
