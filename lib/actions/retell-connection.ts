"use server";

import { getCurrentMembership } from "@/lib/current-business";
import { validateRetellConnection, listAgentsV2 } from "@/lib/retell";

export type RetellConnectionStatus =
  | { connected: true; voiceCount: number; accountAgentCount: number }
  | { connected: false; error: string; isAuthError: boolean; isRateLimited: boolean };

// A genuine, real-time check — not a cached flag — because the whole point
// is to catch a revoked/expired key or an outage, not just report "we once
// connected successfully." Any signed-in member can see this (it's read-only
// account-level status, not a business secret), matching the read access
// level already used for phone/agent status.
export async function getRetellConnectionStatus(): Promise<RetellConnectionStatus | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const result = await validateRetellConnection();
  if (!result.ok) {
    return {
      connected: false,
      error: result.error,
      isAuthError: result.isAuthError,
      isRateLimited: result.isRateLimited,
    };
  }

  // A second, independent call (list-agents, not list-voices) — confirms the
  // key can do more than read a static catalog, and gives a real number to
  // show ("Retell account: 2 agents") instead of just a green dot.
  let accountAgentCount = 0;
  try {
    accountAgentCount = (await listAgentsV2()).length;
  } catch {
    // If this second call fails after the first succeeded, still report
    // "connected" (the key works) rather than hide the voice-count result
    // behind a failure in a call we weren't asked to guarantee.
  }

  return { connected: true, voiceCount: result.voiceCount, accountAgentCount };
}
