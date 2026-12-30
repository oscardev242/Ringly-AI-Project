import "server-only";
import { redirect } from "next/navigation";
import { getCurrentMembership, type CurrentMembership } from "@/lib/current-business";
import { hasAccess, type Level, type Section } from "@/lib/permissions";

// Page-level gate, in addition to (never instead of) the RLS policies that
// actually enforce this at the data layer — this just keeps a restricted
// teammate from landing on a blank/broken page for a section they have no
// access to, including by typing the URL directly.
export async function requirePageAccess(
  section: Section,
  min: Level = "view",
): Promise<CurrentMembership> {
  const membership = await getCurrentMembership();
  if (!membership) redirect("/login");
  if (!hasAccess(membership.permissions[section], min)) redirect("/overview");
  return membership;
}
