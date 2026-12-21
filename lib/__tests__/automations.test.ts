import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("isAutomationAllowedForPlan", () => {
  it("allows only the two default workflows (SMS follow-up, job reminders) on Free", async () => {
    const { isAutomationAllowedForPlan, allowedAutomationsForPlan } = await import("@/lib/automations");
    expect(allowedAutomationsForPlan("free").sort()).toEqual(["job_reminders", "sms_follow_up"]);
    expect(isAutomationAllowedForPlan("free", "urgent_escalation")).toBe(false);
    expect(isAutomationAllowedForPlan("free", "sms_follow_up")).toBe(true);
  });

  it("allows SMS follow-up, job reminders and urgent escalation on Growth", async () => {
    const { isAutomationAllowedForPlan, allowedAutomationsForPlan } = await import("@/lib/automations");
    expect(allowedAutomationsForPlan("growth").sort()).toEqual([
      "job_reminders",
      "sms_follow_up",
      "urgent_escalation",
    ]);
    expect(isAutomationAllowedForPlan("growth", "repeat_customer_id")).toBe(false);
    expect(isAutomationAllowedForPlan("growth", "sms_follow_up")).toBe(true);
  });

  it("allows all 7 automations on Pro, Enterprise and Custom", async () => {
    const { isAutomationAllowedForPlan, AUTOMATION_META } = await import("@/lib/automations");
    const types = Object.keys(AUTOMATION_META) as (keyof typeof AUTOMATION_META)[];
    for (const planId of ["pro", "enterprise", "custom"] as const) {
      for (const type of types) {
        expect(isAutomationAllowedForPlan(planId, type)).toBe(true);
      }
    }
  });
});

describe("renderTemplate", () => {
  it("substitutes known tokens and leaves unknown ones untouched", async () => {
    const { renderTemplate } = await import("@/lib/automations");
    const result = renderTemplate("Hi from {business_name}, re: {missing}", { business_name: "Jamie Plumbing" });
    expect(result).toBe("Hi from Jamie Plumbing, re: {missing}");
  });
});

type MockResult = { data?: unknown; error?: unknown };

function makeInsertMock(result: MockResult) {
  const builder: Record<string, unknown> = {};
  builder.insert = vi.fn(() => builder);
  builder.select = vi.fn(() => builder);
  builder.single = vi.fn(() => Promise.resolve(result));
  return { from: vi.fn(() => builder) };
}

describe("logAutomationRun", () => {
  it("returns an id when the insert succeeds", async () => {
    const { logAutomationRun } = await import("@/lib/automations");
    const supabase = makeInsertMock({ data: { id: "run-1" }, error: null });

    const result = await logAutomationRun(supabase as never, {
      businessId: "biz-1",
      type: "sms_follow_up",
      status: "scheduled",
    });

    expect(result).toEqual({ id: "run-1", duplicate: false });
  });

  it("reports a duplicate (not an error) on a 23505 unique violation", async () => {
    const { logAutomationRun } = await import("@/lib/automations");
    const supabase = makeInsertMock({ data: null, error: { code: "23505" } });

    const result = await logAutomationRun(supabase as never, {
      businessId: "biz-1",
      type: "sms_follow_up",
      triggerRef: "call-1",
      status: "scheduled",
    });

    expect(result).toEqual({ duplicate: true });
  });

  it("fails safe (reports a duplicate) on any other insert error, never a second send", async () => {
    const { logAutomationRun } = await import("@/lib/automations");
    const supabase = makeInsertMock({ data: null, error: { code: "500", message: "connection reset" } });

    const result = await logAutomationRun(supabase as never, {
      businessId: "biz-1",
      type: "job_reminders",
      status: "scheduled",
    });

    expect(result).toEqual({ duplicate: true });
  });
});
