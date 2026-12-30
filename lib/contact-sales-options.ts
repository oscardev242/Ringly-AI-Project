// Kept out of lib/actions/contact-sales.ts ("use server") — a server-action
// module can only export async functions, so a plain constant like this
// needs its own file (same split as app/(auth)/signup/plans.ts).
export const CALLS_PER_WEEK_OPTIONS = [
  ["under_500", "Under 500"],
  ["500_to_1000", "500 to 1,000"],
  ["1000_to_5000", "1,000 to 5,000"],
  ["over_5000", "Over 5,000"],
  ["not_sure", "Not sure"],
] as const;

export type CallsPerWeek = (typeof CALLS_PER_WEEK_OPTIONS)[number][0];
