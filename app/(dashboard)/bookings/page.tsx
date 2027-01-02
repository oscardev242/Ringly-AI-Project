import Link from "next/link";
import { getAllBookings, type BookingListItem } from "@/lib/actions/booking-summaries";
import { BookingsClient } from "./bookings-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function BookingsPage() {
  const result = await getAllBookings();

  if ("error" in result) {
    return (
      <div className="frame">
        <div className="top">
          <div>
            <Link href="/overview" className="link">
              ← Back
            </Link>
            <h1>All bookings</h1>
          </div>
        </div>
        <p className="err" role="alert">
          {result.error}
        </p>
      </div>
    );
  }

  return (
    <BookingsClient
      upcoming={result.upcoming}
      past={result.past}
      timeZone={result.timeZone}
    />
  );
}

export type { BookingListItem };
