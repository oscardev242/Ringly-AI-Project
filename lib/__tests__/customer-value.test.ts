import { describe, expect, it, vi } from "vitest";

// classifyCustomerValue itself touches no I/O, but lib/customer-value.ts
// starts with `import "server-only"` (same reasoning as booking.test.ts) —
// stub it so importing the module doesn't throw outside Next's bundler.
vi.mock("server-only", () => ({}));

const CONFIG = { highMinCompletedJobs: 3, lowMaxCalls: 1, lowMaxAgeDays: 365 };

describe("classifyCustomerValue", () => {
  it("classifies high value once completed jobs reach the threshold", async () => {
    const { classifyCustomerValue } = await import("@/lib/customer-value");
    const { tier, reason } = classifyCustomerValue(
      { completedJobs: 3, totalCalls: 10, daysSinceLastInteraction: 5 },
      CONFIG,
    );
    expect(tier).toBe("high");
    expect(reason).toMatch(/3 completed jobs/);
  });

  it("classifies low value for a single stale call with no completed jobs", async () => {
    const { classifyCustomerValue } = await import("@/lib/customer-value");
    const { tier } = classifyCustomerValue(
      { completedJobs: 0, totalCalls: 1, daysSinceLastInteraction: 400 },
      CONFIG,
    );
    expect(tier).toBe("low");
  });

  it("classifies low value when there's no interaction on record at all", async () => {
    const { classifyCustomerValue } = await import("@/lib/customer-value");
    const { tier, reason } = classifyCustomerValue(
      { completedJobs: 0, totalCalls: 0, daysSinceLastInteraction: null },
      CONFIG,
    );
    expect(tier).toBe("low");
    expect(reason).toMatch(/no booked job yet/);
  });

  it("classifies standard for everything in between", async () => {
    const { classifyCustomerValue } = await import("@/lib/customer-value");
    const { tier } = classifyCustomerValue(
      { completedJobs: 1, totalCalls: 3, daysSinceLastInteraction: 10 },
      CONFIG,
    );
    expect(tier).toBe("standard");
  });

  it("does not classify low value for a recent single call (not yet stale)", async () => {
    const { classifyCustomerValue } = await import("@/lib/customer-value");
    const { tier } = classifyCustomerValue(
      { completedJobs: 0, totalCalls: 1, daysSinceLastInteraction: 5 },
      CONFIG,
    );
    expect(tier).toBe("standard");
  });
});
