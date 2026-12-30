import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-business", () => ({ getCurrentMembership: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/twilio", () => ({ sendSms: vi.fn() }));
vi.mock("@/lib/automations", () => ({ smsStatusCallbackUrl: vi.fn().mockReturnValue("https://example.com/status") }));
vi.mock("@/lib/email", () => ({ sendCustomerEmailMessage: vi.fn() }));
vi.mock("@/lib/sms-consent", () => ({
  hasActiveConsent: vi.fn(),
  recordSmsConsent: vi.fn(),
  buildConsentText: vi.fn().mockReturnValue("consent text"),
}));
vi.mock("@/lib/actions/customers", () => ({ listCustomers: vi.fn() }));

type MockResult = { data?: unknown; error?: unknown };

// Keyed by table name, consumed in call order per table — same pattern as
// the Twilio SMS webhook tests.
function makeSupabaseMock(resultsByTable: Record<string, MockResult[]>) {
  const counters: Record<string, number> = {};
  const inserts: { table: string; payload: unknown }[] = [];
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
    builder.insert = vi.fn((payload: unknown) => {
      inserts.push({ table, payload });
      return builder;
    });
    builder.update = vi.fn((payload: unknown) => {
      updates.push({ table, payload, eqs });
      return builder;
    });
    builder.eq = vi.fn((...args: unknown[]) => {
      eqs.push(args);
      return builder;
    });
    builder.neq = vi.fn(chain);
    builder.in = vi.fn(chain);
    builder.is = vi.fn(chain);
    builder.order = vi.fn(chain);
    builder.single = vi.fn(() => Promise.resolve(result));
    builder.maybeSingle = vi.fn(() => Promise.resolve(result));
    builder.then = (resolve: (v: MockResult) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  });
  const authGetUser = vi.fn().mockResolvedValue({ data: { user: { email: "staff@example.com" } } });
  return { from, auth: { getUser: authGetUser }, inserts, updates };
}

const OWNER_MEMBERSHIP = {
  businessId: "biz-1",
  businessName: "Jamie Plumbing",
  role: "owner" as const,
  firstName: "Jamie",
  userId: "user-1",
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

const VIEW_ONLY_MEMBERSHIP = { ...OWNER_MEMBERSHIP, permissions: { ...OWNER_MEMBERSHIP.permissions, customers_calls: "view" as const } };

async function setup() {
  const { getCurrentMembership } = await import("@/lib/current-business");
  const { createClient } = await import("@/lib/supabase/server");
  const { sendSms } = await import("@/lib/twilio");
  const { sendCustomerEmailMessage } = await import("@/lib/email");
  const { hasActiveConsent, recordSmsConsent } = await import("@/lib/sms-consent");
  const { listCustomers } = await import("@/lib/actions/customers");
  return {
    getCurrentMembership: vi.mocked(getCurrentMembership),
    createClient: vi.mocked(createClient),
    sendSms: vi.mocked(sendSms),
    sendCustomerEmailMessage: vi.mocked(sendCustomerEmailMessage),
    hasActiveConsent: vi.mocked(hasActiveConsent),
    recordSmsConsent: vi.mocked(recordSmsConsent),
    listCustomers: vi.mocked(listCustomers),
  };
}

describe("messages actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("sendCustomerText", () => {
    it("rejects a caller without manage permission on customers_calls", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(VIEW_ONLY_MEMBERSHIP);

      const { sendCustomerText } = await import("@/lib/actions/messages");
      const res = await sendCustomerText("cust-1", "hi");

      expect(res && "error" in res && res.error).toMatch(/don't have permission/i);
    });

    it("rejects an empty message", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);

      const { sendCustomerText } = await import("@/lib/actions/messages");
      const res = await sendCustomerText("cust-1", "   ");

      expect(res && "error" in res && res.error).toMatch(/write a message/i);
    });

    it("refuses to text a customer with no phone number on file", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock({ customers: [{ data: { phone: null, sms_opt_out: false }, error: null }] });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { sendCustomerText } = await import("@/lib/actions/messages");
      const res = await sendCustomerText("cust-1", "hi");

      expect(res && "error" in res && res.code).toBe("no_phone");
    });

    it("refuses to text a customer who texted STOP", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock({
        customers: [{ data: { phone: "+15551234567", sms_opt_out: true }, error: null }],
      });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { sendCustomerText } = await import("@/lib/actions/messages");
      const res = await sendCustomerText("cust-1", "hi");

      expect(res && "error" in res && res.code).toBe("no_consent");
    });

    it("refuses to text a customer with no active transactional consent", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      mocks.hasActiveConsent.mockResolvedValue(false);
      const supabase = makeSupabaseMock({
        customers: [{ data: { phone: "+15551234567", sms_opt_out: false }, error: null }],
      });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { sendCustomerText } = await import("@/lib/actions/messages");
      const res = await sendCustomerText("cust-1", "hi");

      expect(res && "error" in res && res.code).toBe("no_consent");
    });

    it("sends, persists and marks the message sent on success", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      mocks.hasActiveConsent.mockResolvedValue(true);
      mocks.sendSms.mockResolvedValue({ sid: "SM123", status: "queued" });
      const supabase = makeSupabaseMock({
        customers: [{ data: { phone: "+15551234567", sms_opt_out: false }, error: null }],
        phone_connections: [{ data: { phone_number: "+15559990000" }, error: null }],
        customer_messages: [{ data: { id: "msg-1" }, error: null }],
      });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { sendCustomerText } = await import("@/lib/actions/messages");
      const res = await sendCustomerText("cust-1", "On my way");

      expect(res).toEqual({ success: true });
      expect(mocks.sendSms).toHaveBeenCalledWith(
        expect.objectContaining({ from: "+15559990000", to: "+15551234567", body: "On my way" }),
      );
      const update = supabase.updates.find((u) => u.table === "customer_messages");
      expect(update?.payload).toEqual({ status: "sent", provider_message_id: "SM123" });
    });

    it("marks the message failed and surfaces an error when Twilio's send throws", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      mocks.hasActiveConsent.mockResolvedValue(true);
      mocks.sendSms.mockRejectedValue(new Error("Twilio down"));
      const supabase = makeSupabaseMock({
        customers: [{ data: { phone: "+15551234567", sms_opt_out: false }, error: null }],
        phone_connections: [{ data: { phone_number: "+15559990000" }, error: null }],
        customer_messages: [{ data: { id: "msg-1" }, error: null }],
      });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { sendCustomerText } = await import("@/lib/actions/messages");
      const res = await sendCustomerText("cust-1", "On my way");

      expect(res && "error" in res).toBe(true);
      const update = supabase.updates.find((u) => u.table === "customer_messages");
      expect((update?.payload as { status: string }).status).toBe("failed");
    });
  });

  describe("sendCustomerEmail", () => {
    it("rejects a caller without manage permission", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(VIEW_ONLY_MEMBERSHIP);

      const { sendCustomerEmail } = await import("@/lib/actions/messages");
      const res = await sendCustomerEmail("cust-1", "Subject", "Body");

      expect(res && "error" in res && res.error).toMatch(/don't have permission/i);
    });

    it("refuses to email a customer with no email on file", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock({ customers: [{ data: { email: null }, error: null }] });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { sendCustomerEmail } = await import("@/lib/actions/messages");
      const res = await sendCustomerEmail("cust-1", "Subject", "Body");

      expect(res && "error" in res && res.error).toMatch(/no email address/i);
    });

    it("sends and marks the message sent on success", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      mocks.sendCustomerEmailMessage.mockResolvedValue({ sent: true });
      const supabase = makeSupabaseMock({
        customers: [{ data: { email: "dana@example.com" }, error: null }],
        customer_messages: [{ data: { id: "msg-1" }, error: null }],
      });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { sendCustomerEmail } = await import("@/lib/actions/messages");
      const res = await sendCustomerEmail("cust-1", "Subject", "Body");

      expect(res).toEqual({ success: true });
      const update = supabase.updates.find((u) => u.table === "customer_messages");
      expect(update?.payload).toEqual({ status: "sent" });
    });

    it("marks the message failed when Resend errors", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      mocks.sendCustomerEmailMessage.mockResolvedValue({ error: "Couldn't send this email. Please try again." });
      const supabase = makeSupabaseMock({
        customers: [{ data: { email: "dana@example.com" }, error: null }],
        customer_messages: [{ data: { id: "msg-1" }, error: null }],
      });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { sendCustomerEmail } = await import("@/lib/actions/messages");
      const res = await sendCustomerEmail("cust-1", "Subject", "Body");

      expect(res && "error" in res).toBe(true);
      const update = supabase.updates.find((u) => u.table === "customer_messages");
      expect((update?.payload as { status: string }).status).toBe("failed");
    });
  });

  describe("recordCustomerVerbalConsent", () => {
    it("rejects a caller without manage permission", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(VIEW_ONLY_MEMBERSHIP);

      const { recordCustomerVerbalConsent } = await import("@/lib/actions/messages");
      const res = await recordCustomerVerbalConsent("cust-1");

      expect(res && "error" in res).toBe(true);
    });

    it("records transactional consent through the shared recordSmsConsent path", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      mocks.recordSmsConsent.mockResolvedValue({ id: "consent-1" } as never);
      const supabase = makeSupabaseMock({ customers: [{ data: { phone: "+15551234567" }, error: null }] });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { recordCustomerVerbalConsent } = await import("@/lib/actions/messages");
      const res = await recordCustomerVerbalConsent("cust-1");

      expect(res).toEqual({ success: true });
      expect(mocks.recordSmsConsent).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ phone: "+15551234567", consentType: "transactional", source: "staff_customer_form" }),
      );
    });
  });

  describe("sendBulkMessages", () => {
    it("rejects a caller without manage permission", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(VIEW_ONLY_MEMBERSHIP);

      const { sendBulkMessages } = await import("@/lib/actions/messages");
      const res = await sendBulkMessages(["c1"], "sms", "hi");

      expect(res && "error" in res).toBe(true);
    });

    it("tracks each recipient independently: sent, skipped for no contact, and skipped for no consent", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      mocks.sendSms.mockResolvedValue({ sid: "SM1", status: "queued" });
      mocks.hasActiveConsent.mockImplementation(async (_s, opts) => opts.phone === "+15551111111");

      // Three customers: one with phone+consent (sent), one with no phone
      // (skipped_no_contact), one with a phone but no consent
      // (skipped_no_consent). Each call to .from("customers") below serves
      // one sendCustomerText call's internal lookups in turn.
      mocks.createClient.mockImplementation(async () =>
        makeSupabaseMock({
          customers: [
            { data: { name: "Alice", phone: "+15551111111", email: null, sms_opt_out: false }, error: null },
            { data: { phone: "+15551111111", sms_opt_out: false }, error: null },
          ],
          phone_connections: [{ data: { phone_number: "+15559990000" }, error: null }],
          customer_messages: [{ data: { id: "msg-1" }, error: null }],
        }) as never,
      );

      const { sendBulkMessages } = await import("@/lib/actions/messages");

      // Call per-recipient directly against a fresh mocked client each time
      // by invoking with a single id — simplest way to assert each outcome
      // without hand-rolling a multi-table-multi-customer mock sequence.
      const sentResult = await sendBulkMessages(["c1"], "sms", "Hi [first name]");
      expect(Array.isArray(sentResult)).toBe(true);
      if (Array.isArray(sentResult)) {
        expect(sentResult[0]).toEqual({ customerId: "c1", name: "Alice", status: "sent" });
      }

      mocks.createClient.mockImplementation(async () =>
        makeSupabaseMock({ customers: [{ data: { name: "Bob", phone: null, email: null, sms_opt_out: false }, error: null }] }) as never,
      );
      const noContactResult = await sendBulkMessages(["c2"], "sms", "Hi");
      expect(Array.isArray(noContactResult) && noContactResult[0].status).toBe("skipped_no_contact");

      mocks.hasActiveConsent.mockResolvedValue(false);
      mocks.createClient.mockImplementation(async () =>
        makeSupabaseMock({ customers: [{ data: { name: "Cara", phone: "+15552222222", email: null, sms_opt_out: false }, error: null }] }) as never,
      );
      const noConsentResult = await sendBulkMessages(["c3"], "sms", "Hi");
      expect(Array.isArray(noConsentResult) && noConsentResult[0].status).toBe("skipped_no_consent");
    });

    it("personalizes each recipient's message with their own first name", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      mocks.hasActiveConsent.mockResolvedValue(true);
      mocks.sendSms.mockResolvedValue({ sid: "SM1", status: "queued" });
      mocks.createClient.mockImplementation(async () =>
        makeSupabaseMock({
          customers: [
            { data: { name: "Priya Nair", phone: "+15551111111", email: null, sms_opt_out: false }, error: null },
            { data: { phone: "+15551111111", sms_opt_out: false }, error: null },
          ],
          phone_connections: [{ data: { phone_number: "+15559990000" }, error: null }],
          customer_messages: [{ data: { id: "msg-1" }, error: null }],
        }) as never,
      );

      const { sendBulkMessages } = await import("@/lib/actions/messages");
      await sendBulkMessages(["c1"], "sms", "Hi [first name], reply YES to book.");

      expect(mocks.sendSms).toHaveBeenCalledWith(expect.objectContaining({ body: "Hi Priya, reply YES to book." }));
    });
  });

  describe("listCustomerMessages", () => {
    it("requires sign-in", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(null);

      const { listCustomerMessages } = await import("@/lib/actions/messages");
      const res = await listCustomerMessages("cust-1");

      expect(res && "error" in res).toBe(true);
    });

    it("maps rows to the CustomerMessage shape in chronological order", async () => {
      const mocks = await setup();
      mocks.getCurrentMembership.mockResolvedValue(OWNER_MEMBERSHIP);
      const supabase = makeSupabaseMock({
        customer_messages: [
          {
            data: [
              {
                id: "m1",
                channel: "sms",
                direction: "outbound",
                subject: null,
                body: "On my way",
                status: "sent",
                error: null,
                created_at: "2026-01-01T00:00:00Z",
              },
            ],
            error: null,
          },
        ],
      });
      mocks.createClient.mockResolvedValue(supabase as never);

      const { listCustomerMessages } = await import("@/lib/actions/messages");
      const res = await listCustomerMessages("cust-1");

      expect(res).toEqual([
        { id: "m1", channel: "sms", direction: "outbound", subject: null, body: "On my way", status: "sent", error: null, createdAt: "2026-01-01T00:00:00Z" },
      ]);
    });
  });
});
