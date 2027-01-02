import { getBookingDetail } from "@/lib/actions/booking-summaries";
import { BookingDetailClient } from "./booking-detail-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function BookingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getBookingDetail(id);

  if ("error" in result) {
    return (
      <div className="frame">
        <p className="err" role="alert">
          {result.error}
        </p>
      </div>
    );
  }

  return <BookingDetailClient booking={result} />;
}
