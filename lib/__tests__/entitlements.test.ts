import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("getEntitlementsForPlan", () => {
  it("matches the Free plan's spec: 20 calls, 1 calendar, 1 phone, 2 default workflows, no custom agents", async () => {
    const { getEntitlementsForPlan } = await import("@/lib/entitlements");
    const e = getEntitlementsForPlan("free");
    expect(e.callsCap).toBe(20);
    expect(e.calendarLimit).toBe(1);
    expect(e.phoneLimit).toBe(1);
    expect(e.automations.sort()).toEqual(["job_reminders", "sms_follow_up"]);
    expect(e.customVoiceAgents).toBe(false);
    expect(e.prioritySupport).toBe(false);
    expect(e.customAnalytics).toBe(false);
    expect(e.customPortal).toBe(false);
  });

  it("matches the Growth plan's spec: 300 minutes, 3 calendars, 1 phone, 3 abilities, no custom agents", async () => {
    const { getEntitlementsForPlan } = await import("@/lib/entitlements");
    const e = getEntitlementsForPlan("growth");
    expect(e.monthlyPrice).toBe(249);
    expect(e.minutesIncluded).toBe(300);
    expect(e.calendarLimit).toBe(3);
    expect(e.phoneLimit).toBe(1);
    expect(e.automations.sort()).toEqual(["job_reminders", "sms_follow_up", "urgent_escalation"]);
    expect(e.customVoiceAgents).toBe(false);
    expect(e.prioritySupport).toBe(false);
    expect(e.customAnalytics).toBe(false);
  });

  it("matches the Pro plan's spec: 750 minutes, 10 calendars, custom agents and priority support, no custom analytics", async () => {
    const { getEntitlementsForPlan } = await import("@/lib/entitlements");
    const e = getEntitlementsForPlan("pro");
    expect(e.monthlyPrice).toBe(429);
    expect(e.minutesIncluded).toBe(750);
    expect(e.calendarLimit).toBe(10);
    expect(e.automations.length).toBe(7);
    expect(e.customVoiceAgents).toBe(true);
    expect(e.prioritySupport).toBe(true);
    expect(e.customAnalytics).toBe(false);
    expect(e.customPortal).toBe(false);
  });

  it("matches the Enterprise plan's spec: 1300 minutes, unlimited calendars, 5 phones, custom analytics and portal", async () => {
    const { getEntitlementsForPlan } = await import("@/lib/entitlements");
    const e = getEntitlementsForPlan("enterprise");
    expect(e.monthlyPrice).toBe(799);
    expect(e.minutesIncluded).toBe(1300);
    expect(e.calendarLimit).toBeNull();
    expect(e.phoneLimit).toBe(5);
    expect(e.customVoiceAgents).toBe(true);
    expect(e.customAnalytics).toBe(true);
    expect(e.customPortal).toBe(true);
  });

  it("matches the Custom plan's spec: everything custom-configured, all abilities", async () => {
    const { getEntitlementsForPlan } = await import("@/lib/entitlements");
    const e = getEntitlementsForPlan("custom");
    expect(e.monthlyPrice).toBeNull();
    expect(e.calendarLimit).toBeNull();
    expect(e.automations.length).toBe(7);
    expect(e.customVoiceAgents).toBe(true);
    expect(e.customAnalytics).toBe(true);
    expect(e.customPortal).toBe(true);
  });
});

describe("canCreateCustomVoiceAgent / canAccessCustomAnalytics", () => {
  it("gates custom voice agents to Pro and above", async () => {
    const { canCreateCustomVoiceAgent } = await import("@/lib/entitlements");
    expect(canCreateCustomVoiceAgent("free")).toBe(false);
    expect(canCreateCustomVoiceAgent("growth")).toBe(false);
    expect(canCreateCustomVoiceAgent("pro")).toBe(true);
    expect(canCreateCustomVoiceAgent("enterprise")).toBe(true);
    expect(canCreateCustomVoiceAgent("custom")).toBe(true);
  });

  it("gates custom analytics to Enterprise and above", async () => {
    const { canAccessCustomAnalytics } = await import("@/lib/entitlements");
    expect(canAccessCustomAnalytics("free")).toBe(false);
    expect(canAccessCustomAnalytics("growth")).toBe(false);
    expect(canAccessCustomAnalytics("pro")).toBe(false);
    expect(canAccessCustomAnalytics("enterprise")).toBe(true);
    expect(canAccessCustomAnalytics("custom")).toBe(true);
  });
});

describe("minimumPlanFor / minimumPlanForAutomation", () => {
  it("finds the cheapest plan unlocking each boolean feature", async () => {
    const { minimumPlanFor } = await import("@/lib/entitlements");
    expect(minimumPlanFor("customVoiceAgents")).toBe("pro");
    expect(minimumPlanFor("prioritySupport")).toBe("pro");
    expect(minimumPlanFor("customAnalytics")).toBe("enterprise");
    expect(minimumPlanFor("customPortal")).toBe("enterprise");
  });

  it("finds the cheapest plan unlocking each automation", async () => {
    const { minimumPlanForAutomation } = await import("@/lib/entitlements");
    expect(minimumPlanForAutomation("sms_follow_up")).toBe("free");
    expect(minimumPlanForAutomation("job_reminders")).toBe("free");
    expect(minimumPlanForAutomation("urgent_escalation")).toBe("growth");
    expect(minimumPlanForAutomation("repeat_customer_id")).toBe("pro");
  });
});
