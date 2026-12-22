import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getAvailableVoices, getPhoneStatus, getPremiumVoiceCatalog } from "@/lib/actions/phone";
import { listBusinessAgents, listImportableAgents } from "@/lib/actions/agents";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { canCreateCustomVoiceAgent, minimumPlanFor } from "@/lib/entitlements";
import { AiReceptionistClient } from "./ai-receptionist-client";
import { AgentLibrary } from "./agent-library";
import { ProVoiceStudio } from "./pro-voice-studio";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function AiReceptionistPage() {
  const membership = await getCurrentMembership();
  const businessName = membership?.businessName ?? "Your business";

  const supabase = await createClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("opens_at, closes_at")
    .eq("id", membership?.businessId ?? "")
    .maybeSingle();

  const [voicesResult, phoneStatus, agentsResult, importableResult, premiumVoicesResult] = await Promise.all([
    getAvailableVoices(),
    getPhoneStatus(),
    listBusinessAgents(),
    listImportableAgents(),
    getPremiumVoiceCatalog(),
  ]);
  const voices = "error" in voicesResult ? [] : voicesResult;
  const agentActive = !("error" in phoneStatus) && phoneStatus.agentStatus === "active";
  const agents = "error" in agentsResult ? [] : agentsResult;
  const importable = "error" in importableResult ? [] : importableResult;
  const premiumVoices = "error" in premiumVoicesResult ? [] : premiumVoicesResult;

  const planId = membership ? await getBusinessPlanId(supabase, membership.businessId) : "free";
  const allowCustomAgents = canCreateCustomVoiceAgent(planId);
  const customAgentMinPlan = minimumPlanFor("customVoiceAgents");

  // The one receptionist actually wired to take real calls. Mirrors
  // app/api/webhooks/twilio/voice/route.ts's own resolution order exactly:
  // a phone number's explicit retell_agent_id first, else the business's
  // most-recently-assigned agent (retell_agents.assigned_at) — the fallback
  // the webhook already uses for numbers (or businesses) that don't have an
  // explicit per-number assignment. Without this second branch, a business
  // with no phone_connections row yet (hasn't connected a number) could
  // never see — or have recorded — which voice it picked: setActiveAgentForCalls
  // would have nothing to update, every "Use" click would look like a no-op.
  let activeAgentId: string | null = null;
  let activeVoiceId: string | null = null;
  let activeAgentName: string | null = null;
  let activeKind: "standard" | "pro" | "other" = "other";
  if (membership) {
    const { data: activeConn } = await supabase
      .from("phone_connections")
      .select("retell_agent_id")
      .eq("business_id", membership.businessId)
      .not("retell_agent_id", "is", null)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    let activeAgentRowId = activeConn?.retell_agent_id ?? null;
    if (!activeAgentRowId) {
      const { data: mostRecentlyAssigned } = await supabase
        .from("retell_agents")
        .select("id")
        .eq("business_id", membership.businessId)
        .not("assigned_at", "is", null)
        .order("assigned_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      activeAgentRowId = mostRecentlyAssigned?.id ?? null;
    }
    if (activeAgentRowId) {
      const { data: activeAgentRow } = await supabase
        .from("retell_agents")
        .select("id, name, voice_id, config")
        .eq("id", activeAgentRowId)
        .maybeSingle();
      activeAgentId = activeAgentRow?.id ?? null;
      activeVoiceId = activeAgentRow?.voice_id ?? null;
      activeAgentName = activeAgentRow?.name ?? null;
      const config = activeAgentRow?.config as { kind?: string; standardVoiceSlot?: boolean } | null;
      activeKind = config?.standardVoiceSlot ? "standard" : config?.kind === "builder" ? "pro" : "other";
    }
  }

  // Resolve the active voice to a human name/descriptor from whichever
  // catalog it actually came from — a premium voice_id can coincidentally
  // also exist in the full (unfiltered-by-UI) Standard voices catalog, so
  // activeKind (the real source of truth: which config created this agent)
  // decides which lookup to prefer, not just whichever matches first.
  const standardMatch = activeVoiceId ? voices.find((v) => v.voice_id === activeVoiceId) : undefined;
  const premiumMatch = activeVoiceId ? premiumVoices.find((v) => v.voiceId === activeVoiceId) : undefined;
  const activeStandardVoice = activeKind === "pro" ? undefined : standardMatch;
  const activePremiumVoice = activeKind === "pro" ? premiumMatch : activeKind === "standard" ? undefined : premiumMatch;
  const activeVoiceDisplayName = activeStandardVoice?.voice_name ?? activePremiumVoice?.name ?? activeAgentName ?? null;
  const activeVoiceDescriptor = activeStandardVoice
    ? `${activeStandardVoice.gender}, ${activeStandardVoice.provider}${activeStandardVoice.age ? `, ${activeStandardVoice.age}` : ""}`
    : activePremiumVoice
      ? `${activePremiumVoice.accent} ${activePremiumVoice.gender}, ${activePremiumVoice.descriptor}`
      : null;
  const activeSourceLabel =
    activeKind === "standard" ? "Standard voice" : activeKind === "pro" ? "Pro Voice Studio" : "Custom agent";

  return (
    <div className="frame">
      <div className="top">
        <div>
          <h1>AI Receptionist</h1>
          <p className="sub">
            Tell Ringly how to sound, what it knows and when to fetch you.
          </p>
        </div>
      </div>
      <section className="card">
        <h2>Voice in use right now</h2>
        {activeAgentId ? (
          <div className="conn" style={{ marginTop: 10 }}>
            <span className="ico" aria-hidden="true">
              •
            </span>
            <div>
              <b>{activeVoiceDisplayName ?? "Unnamed voice"}</b>
              <br />
              <span className="sub">
                {activeSourceLabel}
                {activeAgentName ? ` — ${activeAgentName}` : ""}
                {activeVoiceDescriptor ? ` · ${activeVoiceDescriptor}` : ""}
              </span>
            </div>
            <div className="row">
              <span className="chip ok">Connected</span>
            </div>
          </div>
        ) : (
          <p className="empty" style={{ padding: "12px 0" }}>
            No voice is wired up yet — pick one below, from Standard voices or Pro Voice Studio.
          </p>
        )}
      </section>

      <AgentLibrary
        initialAgents={agents}
        initialImportable={importable}
        voices={voices}
        allowCustomAgents={allowCustomAgents}
        currentPlanId={planId}
        customAgentMinPlan={customAgentMinPlan}
        activeAgentId={activeAgentId}
      />
      <AiReceptionistClient
        businessName={businessName}
        greeting={`Hi! This is ${businessName}. How can I help you today?`}
        opensAt={business?.opens_at ?? "08:00"}
        closesAt={business?.closes_at ?? "17:00"}
        voices={voices}
        agentActive={agentActive}
        activeVoiceId={activeVoiceId}
        proVoiceStudio={{
          initialAgents: agents,
          premiumVoices,
          allowed: allowCustomAgents,
          currentPlanId: planId,
          minPlanId: customAgentMinPlan,
          activeAgentId,
        }}
      />
    </div>
  );
}
