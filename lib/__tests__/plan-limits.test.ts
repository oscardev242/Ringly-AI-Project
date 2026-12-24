import { describe, expect, it } from "vitest";
import { hasReachedMonthlyMinutesCap } from "@/lib/plan-limits";

type Row = { business_id?: string; plan_id?: string; duration_seconds?: number | null };

// A minimal Supabase mock covering exactly the two query shapes
// hasReachedMonthlyMinutesCap needs: `businesses` (plan_id lookup, ends in
// maybeSingle) and `calls` (duration_seconds rows, ends in gte).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function makeSupabaseMock(businessRow: Row | null, callRows: Row[]): any {
  return {
    from(table: string) {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.maybeSingle = async () => ({ data: table === "businesses" ? businessRow : null, error: null });
      builder.gte = async () => ({ data: table === "calls" ? callRows : [], error: null });
      return builder;
    },
  };
}

describe("hasReachedMonthlyMinutesCap", () => {
  it("is never reached for a plan with no minutes cap", async () => {
    const supabase = makeSupabaseMock({ plan_id: "growth" }, [{ duration_seconds: 100000 }]);
    expect(await hasReachedMonthlyMinutesCap(supabase, "biz-1")).toBe(false);
  });

  it("is not reached when total call duration is under Free's 45-minute cap", async () => {
    const supabase = makeSupabaseMock({ plan_id: "free" }, [
      { duration_seconds: 600 },
      { duration_seconds: 900 },
    ]);
    expect(await hasReachedMonthlyMinutesCap(supabase, "biz-1")).toBe(false);
  });

  it("is reached once total call duration hits Free's 45-minute cap, regardless of call count", async () => {
    const supabase = makeSupabaseMock({ plan_id: "free" }, [
      { duration_seconds: 1500 },
      { duration_seconds: 1200 },
    ]);
    expect(await hasReachedMonthlyMinutesCap(supabase, "biz-1")).toBe(true);
  });

  it("treats a single long call the same as many short ones", async () => {
    const supabase = makeSupabaseMock({ plan_id: "free" }, [{ duration_seconds: 2700 }]);
    expect(await hasReachedMonthlyMinutesCap(supabase, "biz-1")).toBe(true);
  });

  it("falls back to the free plan when plan_id is missing or unknown", async () => {
    const supabase = makeSupabaseMock(null, [{ duration_seconds: 3000 }]);
    expect(await hasReachedMonthlyMinutesCap(supabase, "biz-1")).toBe(true);
  });
});
