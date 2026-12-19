import { getCallHistory } from "@/lib/actions/phone";
import { CallInbox } from "./call-inbox";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function ConversationsPage() {
  const result = await getCallHistory();
  const calls = "error" in result ? [] : result;

  return (
    <div className="frame">
      <div className="top">
        <h1>Conversations</h1>
        <p className="sub">Every call, text and email in one inbox.</p>
      </div>
      <CallInbox calls={calls} />
    </div>
  );
}
