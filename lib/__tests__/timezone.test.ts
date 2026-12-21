import { describe, expect, it } from "vitest";
import { zonedTimeToUtc, formatNowInTimeZone } from "@/lib/timezone";

describe("zonedTimeToUtc", () => {
  it("converts a US Eastern wall-clock time (standard time, UTC-5)", () => {
    // Jan 15 2026, 2:00 PM in New York (EST, UTC-5) = 19:00 UTC.
    const result = zonedTimeToUtc("2026-01-15", "14:00", "America/New_York");
    expect(result.toISOString()).toBe("2026-01-15T19:00:00.000Z");
  });

  it("converts a US Eastern wall-clock time during daylight saving (UTC-4)", () => {
    // Jul 15 2026, 2:00 PM in New York (EDT, UTC-4) = 18:00 UTC.
    const result = zonedTimeToUtc("2026-07-15", "14:00", "America/New_York");
    expect(result.toISOString()).toBe("2026-07-15T18:00:00.000Z");
  });

  it("converts an Australian wall-clock time ahead of UTC", () => {
    // Jan 15 2026, 2:00 PM in Melbourne (AEDT, UTC+11) = Jan 15 03:00 UTC.
    const result = zonedTimeToUtc("2026-01-15", "14:00", "Australia/Melbourne");
    expect(result.toISOString()).toBe("2026-01-15T03:00:00.000Z");
  });

  it("round-trips back to the same local wall-clock time", () => {
    const utc = zonedTimeToUtc("2026-03-04", "09:30", "America/Chicago");
    const backToLocal = utc.toLocaleString("en-US", {
      timeZone: "America/Chicago",
      hourCycle: "h23",
    });
    expect(backToLocal).toContain("09:30");
  });
});

describe("formatNowInTimeZone", () => {
  it("returns a non-empty human-readable string", () => {
    expect(formatNowInTimeZone("America/New_York").length).toBeGreaterThan(0);
    expect(formatNowInTimeZone("UTC").length).toBeGreaterThan(0);
  });
});
