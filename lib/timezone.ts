// No date library is a dependency here — these are the two small,
// well-known Intl-based tricks for going between a business's local wall
// clock and a real UTC instant, used by the live AI-booking path (the AI
// receptionist works in the business's local time, not UTC or the server's
// time; see app/api/webhooks/retell/book-appointment/route.ts).

// How far `timeZone`'s wall clock is ahead of UTC at `instant`, in minutes.
// Positive for timezones ahead of UTC (e.g. Australia), negative for
// timezones behind it (e.g. US).
function offsetMinutesAt(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return (asUtc - instant.getTime()) / 60000;
}

// Converts a local wall-clock date + time in `timeZone` (e.g. "2026-03-04",
// "14:00" meaning 2pm at the business) into the real UTC instant it refers
// to. Two passes handle the rare case where the initial guess's offset
// differs from the target instant's actual offset (a DST transition).
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const naive = new Date(`${date}T${time}:00.000Z`);
  const offset1 = offsetMinutesAt(naive, timeZone);
  const guess = new Date(naive.getTime() - offset1 * 60000);
  const offset2 = offsetMinutesAt(guess, timeZone);
  if (offset2 === offset1) return guess;
  return new Date(naive.getTime() - offset2 * 60000);
}

// A human-readable "right now, at the business" string for the AI
// receptionist's prompt context — e.g. "Tuesday, March 3, 2026, 2:15 PM" —
// so it can resolve relative dates ("tomorrow", "next Friday") against the
// business's own clock instead of guessing or using the server's time.
// A specific UTC instant (e.g. an appointment's starts_at), rendered as the
// business's local date and time — used by job-reminder texts so "2pm
// Tuesday" reads correctly in the business's own timezone, not the server's.
export function formatInstantInTimeZone(
  instant: Date,
  timeZone: string,
): { date: string; time: string } {
  return {
    date: instant.toLocaleDateString("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" }),
    time: instant.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }),
  };
}

export function formatNowInTimeZone(timeZone: string): string {
  return new Date().toLocaleString("en-US", {
    timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
