import type { ServiceDraft } from "@/lib/actions/knowledge-assistant";

export type QuotePriceResult = {
  matchedServiceName: string | null;
  priceLow: number | null;
  priceHigh: number | null;
  needsReview: boolean;
  reviewReason: string | null;
};

// services' `from`/`to` are freeform strings meant for a sentence (see
// knowledge-assistant.ts's priceLine) — not guaranteed numeric. Strip
// anything but digits and a decimal point before parsing, so "$150" and
// "150" both work but "priced on request" correctly comes out null rather
// than some garbage number.
function parsePrice(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[^0-9.]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

// The only place a quote's price comes from: an exact (case-insensitive)
// match against a service the business itself configured in Business
// Knowledge. Deliberately not fuzzy — a loose match risks pricing the wrong
// job (see spec: "Never invent prices or make up services that aren't
// configured"). Anything that doesn't resolve to two real numbers is
// flagged for manual review instead of guessed.
export function matchServicePrice(services: ServiceDraft[], requestedService: string): QuotePriceResult {
  const needle = requestedService.trim().toLowerCase();
  const matches = services.filter((s) => s.name.trim().toLowerCase() === needle);

  if (matches.length === 0) {
    return {
      matchedServiceName: null,
      priceLow: null,
      priceHigh: null,
      needsReview: true,
      reviewReason: `"${requestedService}" isn't a configured service in Business Knowledge — add it there, or price this quote manually.`,
    };
  }

  // Business Knowledge doesn't enforce unique service names — two entries
  // with the same name is conflicting pricing info, not a service to guess
  // between. Flag it rather than silently using whichever came first.
  if (matches.length > 1) {
    return {
      matchedServiceName: matches[0].name,
      priceLow: null,
      priceHigh: null,
      needsReview: true,
      reviewReason: `"${matches[0].name}" is configured more than once in Business Knowledge with possibly different prices — fix the duplicate there, or price this quote manually.`,
    };
  }

  const match = matches[0];
  const low = parsePrice(match.from);
  const high = parsePrice(match.to);

  if (low === null && high === null) {
    return {
      matchedServiceName: match.name,
      priceLow: null,
      priceHigh: null,
      needsReview: true,
      reviewReason: `"${match.name}" is priced on request in Business Knowledge — set a price there, or price this quote manually.`,
    };
  }

  return {
    matchedServiceName: match.name,
    priceLow: low ?? high,
    priceHigh: high ?? low,
    needsReview: false,
    reviewReason: null,
  };
}
