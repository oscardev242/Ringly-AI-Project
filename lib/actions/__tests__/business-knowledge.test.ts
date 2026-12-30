import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KnowledgeDraft } from "@/lib/actions/knowledge-assistant";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/actions/agents", () => ({ updateBuilderAgent: vi.fn() }));
// buildKnowledgeFaqsText (lib/knowledge-text.ts) checks the custom_knowledge
// automation's plan/enabled gate before including knowledge_entries — these
// two don't touch the mocked supabase chain below (which this file's tests
// assume a fixed call order/count for), so they're stubbed instead of left
// to run for real, same reason "server-only" itself is stubbed.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/plan-limits", () => ({ getBusinessPlanId: vi.fn().mockResolvedValue("pro") }));
vi.mock("@/lib/automations", () => ({
  getAutomation: vi.fn().mockResolvedValue({ enabled: true, config: {} }),
  isAutomationAllowedForPlan: vi.fn().mockReturnValue(true),
}));

type MockResult = { data?: unknown; error?: unknown };

function makeSupabaseMock(results: MockResult[]) {
  let i = 0;
  const from = vi.fn(() => {
    const result = results[i++] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.upsert = vi.fn(chain);
    builder.select = vi.fn(chain);
    builder.eq = vi.fn(chain);
    builder.order = vi.fn(chain);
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

function emptyDraft(overrides: Partial<KnowledgeDraft> = {}): KnowledgeDraft {
  return {
    businessType: "plumbing",
    whatYouDo: "",
    address: "",
    suburb: "",
    howToFind: "",
    areas: "",
    services: [],
    policies: { booking: "", payment: "", newCustomers: "", refunds: "" },
    faqs: [],
    ...overrides,
  };
}

async function setup() {
  const { getCurrentMembership } = await import("@/lib/current-business");
  const { createClient } = await import("@/lib/supabase/server");
  const { updateBuilderAgent } = await import("@/lib/actions/agents");
  return {
    getCurrentMembership: vi.mocked(getCurrentMembership),
    createClient: vi.mocked(createClient),
    updateBuilderAgent: vi.mocked(updateBuilderAgent),
  };
}

describe("saveBusinessKnowledge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a non-owner (staff) before touching the database", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue({ ...OWNER_MEMBERSHIP, role: "staff" });

    const { saveBusinessKnowledge } = await import("@/lib/actions/business-knowledge");
    const res = await saveBusinessKnowledge(emptyDraft());

    expect(res && "error" in res && res.error).toMatch(/business owner/i);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("rejects a draft containing a Luhn-valid card number, server-side", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);

    const { saveBusinessKnowledge } = await import("@/lib/actions/business-knowledge");
    // 4111 1111 1111 1111 is a well-known Luhn-valid test card number.
    const res = await saveBusinessKnowledge(
      emptyDraft({ policies: { booking: "", payment: "Card 4111 1111 1111 1111 on file", newCustomers: "", refunds: "" } }),
    );

    expect(res && "error" in res && res.error).toMatch(/card number/i);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("does not flag an ordinary phone number as a card number", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // upsert
      { data: [], error: null }, // retell_agents select
      { data: [], error: null }, // knowledge_entries select
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);

    const { saveBusinessKnowledge } = await import("@/lib/actions/business-knowledge");
    const res = await saveBusinessKnowledge(
      emptyDraft({ whatYouDo: "Call us on 555-123-4567 any time." }),
    );

    expect(res && "success" in res).toBe(true);
  });

  it("on success, pushes the formatted knowledge into every builder-kind agent", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // upsert
      {
        data: [
          { id: "agent-1", config: { kind: "builder" } },
          { id: "agent-2", config: { kind: "imported" } },
        ],
        error: null,
      },
      { data: [], error: null }, // knowledge_entries select
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.updateBuilderAgent.mockResolvedValue(undefined);

    const { saveBusinessKnowledge } = await import("@/lib/actions/business-knowledge");
    const res = await saveBusinessKnowledge(emptyDraft({ whatYouDo: "We fix leaks." }));

    expect(res && "success" in res).toBe(true);
    expect(mocks.updateBuilderAgent).toHaveBeenCalledTimes(1);
    expect(mocks.updateBuilderAgent).toHaveBeenCalledWith(
      "agent-1",
      expect.objectContaining({ knowledgeFaqs: expect.stringContaining("We fix leaks.") }),
    );
  });

  it("still reports success even if the Retell sync for one agent fails", async () => {
    const mocks = await setup();
    mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
    const supabase = makeSupabaseMock([
      { data: null, error: null }, // upsert
      { data: [{ id: "agent-1", config: { kind: "builder" } }], error: null },
      { data: [], error: null }, // knowledge_entries select
    ]);
    mocks.createClient.mockResolvedValue(supabase as never);
    mocks.updateBuilderAgent.mockResolvedValue({ error: "Retell is down" });

    const { saveBusinessKnowledge } = await import("@/lib/actions/business-knowledge");
    const res = await saveBusinessKnowledge(emptyDraft());

    expect(res && "success" in res).toBe(true);
  });
});
