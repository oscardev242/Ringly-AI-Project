import { describe, expect, it } from "vitest";
import { matchServicePrice } from "@/lib/quoting";

describe("matchServicePrice", () => {
  it("matches a configured service case-insensitively and returns its price range", () => {
    const result = matchServicePrice([{ name: "Drain Cleaning", from: "150", to: "250" }], "drain cleaning");
    expect(result).toEqual({
      matchedServiceName: "Drain Cleaning",
      priceLow: 150,
      priceHigh: 250,
      needsReview: false,
      reviewReason: null,
    });
  });

  it("uses a single price for both ends when only one side is set", () => {
    const result = matchServicePrice([{ name: "Call-out fee", from: "75", to: "" }], "Call-out fee");
    expect(result.priceLow).toBe(75);
    expect(result.priceHigh).toBe(75);
    expect(result.needsReview).toBe(false);
  });

  it("flags for manual review when the service isn't configured at all", () => {
    const result = matchServicePrice([{ name: "Drain Cleaning", from: "150", to: "250" }], "Water heater install");
    expect(result.needsReview).toBe(true);
    expect(result.matchedServiceName).toBeNull();
    expect(result.priceLow).toBeNull();
    expect(result.reviewReason).toMatch(/not a configured service|isn't a configured service/i);
  });

  it("flags for manual review when the matched service is priced on request", () => {
    const result = matchServicePrice([{ name: "Custom job", from: "", to: "" }], "Custom job");
    expect(result.needsReview).toBe(true);
    expect(result.matchedServiceName).toBe("Custom job");
    expect(result.priceLow).toBeNull();
    expect(result.priceHigh).toBeNull();
  });

  it("never invents a price for an unconfigured service, even one that sounds similar", () => {
    const result = matchServicePrice([{ name: "Drain cleaning", from: "150", to: "250" }], "Drain cleaning emergency");
    expect(result.needsReview).toBe(true);
    expect(result.priceLow).toBeNull();
  });

  it("flags for manual review instead of guessing when a service name is configured more than once", () => {
    const result = matchServicePrice(
      [
        { name: "Drain cleaning", from: "150", to: "250" },
        { name: "Drain cleaning", from: "300", to: "400" },
      ],
      "Drain cleaning",
    );
    expect(result.needsReview).toBe(true);
    expect(result.priceLow).toBeNull();
    expect(result.priceHigh).toBeNull();
    expect(result.matchedServiceName).toBe("Drain cleaning");
    expect(result.reviewReason).toMatch(/more than once/i);
  });

  it("treats whitespace-only pricing the same as empty — priced on request", () => {
    const result = matchServicePrice([{ name: "Custom job", from: "   ", to: "  " }], "Custom job");
    expect(result.needsReview).toBe(true);
    expect(result.priceLow).toBeNull();
  });

  it("parses a price with currency symbols and thousands separators", () => {
    // parsePrice strips everything but digits and '.', so a comma thousands
    // separator silently vanishes rather than being treated as a decimal —
    // "$1,200" becomes 1200, not 1.200. Documenting this rather than a bug:
    // nothing in Business Knowledge's free-text price fields uses commas.
    const result = matchServicePrice([{ name: "Water heater install", from: "$1,200", to: "$1,800" }], "Water heater install");
    expect(result.priceLow).toBe(1200);
    expect(result.priceHigh).toBe(1800);
  });
});
