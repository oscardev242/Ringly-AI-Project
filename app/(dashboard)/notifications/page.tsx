import { getNotifications, getNotificationPreferences } from "@/lib/actions/notifications";
import { getBookingSummaries } from "@/lib/actions/booking-summaries";
import { NotificationsClient } from "./notifications-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function NotificationsPage() {
  const [notificationsResult, prefsResult, bookingSummariesResult] = await Promise.all([
    getNotifications(),
    getNotificationPreferences(),
    getBookingSummaries(),
  ]);

  return (
    <NotificationsClient
      initialNotifications={"error" in notificationsResult ? [] : notificationsResult}
      notificationsError={"error" in notificationsResult ? notificationsResult.error : null}
      initialPrefs={"error" in prefsResult ? null : prefsResult}
      prefsError={"error" in prefsResult ? prefsResult.error : null}
      bookingSummaries={"error" in bookingSummariesResult ? [] : bookingSummariesResult.summaries}
      bookingSummariesError={"error" in bookingSummariesResult ? bookingSummariesResult.error : null}
      businessTimeZone={"error" in bookingSummariesResult ? "UTC" : bookingSummariesResult.timeZone}
    />
  );
}
