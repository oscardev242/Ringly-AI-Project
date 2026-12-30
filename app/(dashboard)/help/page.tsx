import { getHelpPageData } from "@/lib/actions/help";
import { HelpClient } from "./help-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function HelpPage() {
  const result = await getHelpPageData();

  if ("error" in result) {
    return (
      <div className="frame">
        <div className="top">
          <h1>Help and support</h1>
        </div>
        <p className="err" role="alert">
          {result.error}
        </p>
      </div>
    );
  }

  return <HelpClient data={result} />;
}
