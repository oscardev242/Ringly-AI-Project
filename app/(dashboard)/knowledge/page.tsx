import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { KnowledgeClient } from "./knowledge-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function KnowledgePage() {
  const membership = await getCurrentMembership();
  const businessName = membership?.businessName ?? "Your business";

  const supabase = await createClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("business_type")
    .eq("id", membership?.businessId ?? "")
    .maybeSingle();

  return (
    <KnowledgeClient
      businessName={businessName}
      businessType={business?.business_type ?? "other"}
    />
  );
}
