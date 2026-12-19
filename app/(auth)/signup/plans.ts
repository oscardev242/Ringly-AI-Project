// Placeholder tiers only — real pricing/plan structure is still pending from
// the business owner. Swap this list once that's final; nothing else in the
// signup flow needs to change to pick it up.
export const PLANS: [string, number, string, string][] = [
  ["starter", 59, "500 messages a month", "One calendar and missed-call text-back"],
  [
    "growth",
    149,
    "2,000 messages a month",
    "The whole team, emergencies put through, review requests",
  ],
  ["scale", 349, "6,000 messages a month", "Several locations, set up with you"],
];

export const BUSINESS_TYPES: [string, string][] = [
  ["plumbing", "Plumbing"],
  ["electrical", "Electrical"],
  ["hvac", "HVAC"],
  ["roofing", "Roofing"],
  ["locksmith", "Locksmith"],
  ["pest_control", "Pest control"],
  ["other", "Something else"],
];

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const CALL_MODES: [string, string, string][] = [
  ["missed", "Only the jobs you miss", "Your phone rings first. If nobody picks up, Ringly does."],
  ["after_hours", "Outside opening hours", "You answer during the day. Ringly takes nights and weekends."],
  ["all", "Every call", "Ringly picks up first and puts people through when needed."],
];
