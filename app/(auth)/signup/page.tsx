import { redirect } from "next/navigation";
import { getPlan, isPlanId } from "@/lib/plans";
import { SignupClient } from "./signup-client";

// Reads searchParams, so this page can't be prerendered as static — see
// overview/page.tsx for the same per-page opt-out.
export const instant = false;

// Must only be reachable from a pricing-plan selection: a plan id is
// required in the query string, validated server-side against the real
// plan list. No plan (or an unrecognized one) sends people back to pick one.
export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const { plan: planIdRaw } = await searchParams;

  if (!planIdRaw || !isPlanId(planIdRaw)) {
    redirect("/#pricing");
  }

  const plan = getPlan(planIdRaw);
  return <SignupClient plan={plan} />;
}
