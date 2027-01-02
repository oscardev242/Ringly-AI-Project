import { getNotifications, getNotificationPreferences } from "@/lib/actions/notifications";
import { NotificationsClient } from "./notifications-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function NotificationsPage() {
  const [notificationsResult, prefsResult] = await Promise.all([
    getNotifications(),
    getNotificationPreferences(),
  ]);

  return (
    <NotificationsClient
      initialNotifications={"error" in notificationsResult ? [] : notificationsResult}
      notificationsError={"error" in notificationsResult ? notificationsResult.error : null}
      initialPrefs={"error" in prefsResult ? null : prefsResult}
      prefsError={"error" in prefsResult ? prefsResult.error : null}
    />
  );
}
