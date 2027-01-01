"use client";

import { useEffect, useState, useTransition } from "react";
import {
  provisionRetellAgent,
  disconnectRetellAgent,
  searchNumbers,
  claimNumber,
  getNumberPurchaseQuote,
  type PhoneStatus,
} from "@/lib/actions/phone";
import type { AvailableNumber, UsNumberPricing, UsNumberType } from "@/lib/twilio";
import { WebCallTest } from "./web-call-test";
import { UpgradePopup } from "@/components/upgrade-popup";
import type { PlanId } from "@/lib/plans";

export function formatPhoneNumber(e164: string): string {
  const match = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

// Local numbers only — texting from one still needs full A2P 10DLC
// registration done directly in the Twilio Console (outside Ringly; there's
// no self-serve flow for that here, unlike toll-free's SMS verification
// panel in phone-numbers.tsx, which only renders for a tollfree connection
// and so is simply absent for a local one). Kept as a plain constant (not
// user-facing wording anywhere) rather than exposing the "local"/"toll-free"
// distinction in the UI.
const NUMBER_TYPE: UsNumberType = "local";

function PurchaseConfirm({
  number,
  onCancel,
  onPurchased,
}: {
  number: AvailableNumber;
  onCancel: () => void;
  onPurchased: () => void;
}) {
  const [quote, setQuote] = useState<UsNumberPricing | { error: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [upgradePlanLimit, setUpgradePlanLimit] = useState<{ currentPlanId: PlanId; minPlanId: PlanId } | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getNumberPurchaseQuote(NUMBER_TYPE).then(setQuote);
  }, []);

  function handleConfirm() {
    if (!quote || "error" in quote) return;
    setError(null);
    startTransition(async () => {
      const res = await claimNumber(number.phoneNumber, quote.monthlyRental, NUMBER_TYPE);
      if (res?.error) {
        if (res.planLimit) {
          setUpgradePlanLimit(res.planLimit);
        } else {
          setError(res.error);
        }
        return;
      }
      onPurchased();
    });
  }

  return (
    <div className="card soft" style={{ padding: 16, marginTop: 10 }}>
      <p>
        <b>{formatPhoneNumber(number.phoneNumber)}</b> — {number.locality ? `${number.locality}, ` : ""}
        {number.region ?? number.isoCountry}
      </p>
      {quote === null ? (
        <p className="sub">Checking current Twilio pricing…</p>
      ) : "error" in quote ? (
        <p className="err" role="alert">{quote.error}</p>
      ) : (
        <p className="sub">
          <b>${quote.monthlyRental.toFixed(2)}/month</b> rental, plus <b>${quote.perMinuteInbound.toFixed(4)}/minute</b>{" "}
          for inbound calls — billed to the Twilio account on file. This purchase is immediate and real.
        </p>
      )}
      <p className="sub" style={{ marginTop: 6 }}>
        Calls work immediately once connected. Texting from this number needs a quick, one-time verification step —
        you can submit that from the phone numbers list below after purchase.
      </p>
      {error && (
        <p className="err" role="alert" style={{ marginTop: 10 }}>
          {error}
        </p>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn" type="button" onClick={handleConfirm} disabled={isPending || quote === null || "error" in quote}>
          {isPending ? "Purchasing…" : "Confirm purchase"}
        </button>
        <button className="btn soft" type="button" onClick={onCancel} disabled={isPending}>
          Cancel
        </button>
      </div>
      <UpgradePopup
        open={upgradePlanLimit !== null}
        featureName="More phone number connections"
        reasonText="Your current plan's phone number connection limit has been reached."
        currentPlanId={upgradePlanLimit?.currentPlanId ?? "free"}
        minPlanId={upgradePlanLimit?.minPlanId ?? "enterprise"}
        benefits={["Connect another business phone number", "Keep every line on its own AI receptionist"]}
        onClose={() => setUpgradePlanLimit(null)}
      />
    </div>
  );
}

// Looks up available numbers and walks the owner through purchasing one.
// Self-contained — the caller just decides when to show it and what to do
// once a purchase completes (`onPurchased`); every status row elsewhere on
// the page updates on its own once Next revalidates this path.
export function NumberSearchPanel({ onPurchased }: { onPurchased: () => void }) {
  const [areaCode, setAreaCode] = useState("");
  const [results, setResults] = useState<AvailableNumber[] | null>(null);
  const [confirming, setConfirming] = useState<AvailableNumber | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSearch() {
    setError(null);
    setConfirming(null);
    startTransition(async () => {
      const res = await searchNumbers(areaCode, NUMBER_TYPE);
      if ("error" in res) {
        setError(res.error);
        setResults(null);
      } else {
        setResults(res);
      }
    });
  }

  return (
    <div>
      <p className="sub" style={{ marginBottom: 10 }}>
        Finds you a local business number that works for both calls and texts. This only looks up what&apos;s
        available — nothing is purchased until you confirm a specific number and its price on the next step.
      </p>
      <div className="row" style={{ gap: 8 }}>
        <input
          type="text"
          inputMode="numeric"
          placeholder="Area code"
          value={areaCode}
          onChange={(e) => setAreaCode(e.target.value.replace(/\D/g, "").slice(0, 3))}
          style={{ width: 90 }}
        />
        <button className="btn soft" type="button" onClick={handleSearch} disabled={isPending || areaCode.length !== 3}>
          Search
        </button>
      </div>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {results && (
        <div className="rows" style={{ marginTop: 10 }}>
          {results.length === 0 && <p className="sub">No numbers found — try again in a moment.</p>}
          {results.map((n) => (
            <div className="conn" key={n.phoneNumber}>
              <span className="ico" aria-hidden="true">
                •
              </span>
              <div>
                <b>{formatPhoneNumber(n.phoneNumber)}</b>
                <br />
                <span className="sub">
                  {n.locality ? `${n.locality}, ` : ""}
                  {n.region ?? n.isoCountry}
                </span>
              </div>
              <div className="row">
                <button className="btn soft" type="button" onClick={() => setConfirming(n)} disabled={isPending}>
                  Choose this number
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {confirming && (
        <PurchaseConfirm
          number={confirming}
          onCancel={() => setConfirming(null)}
          onPurchased={() => {
            setConfirming(null);
            setResults(null);
            onPurchased();
          }}
        />
      )}
    </div>
  );
}

// One-click AI receptionist setup/management — Retell builds the agent from
// the business's own profile and opening hours, so there's no form here,
// just provision / re-provision / disconnect.
export function AgentSetupControl({ status }: { status: PhoneStatus }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleProvisionAgent() {
    setError(null);
    startTransition(async () => {
      const res = await provisionRetellAgent();
      if (res?.error) setError(res.error);
    });
  }

  function handleDisconnectAgent() {
    setError(null);
    startTransition(async () => {
      await disconnectRetellAgent();
    });
  }

  return (
    <div>
      <div className="row">
        {status.agentStatus === "active" ? (
          <>
            <button className="btn soft" type="button" onClick={handleProvisionAgent} disabled={isPending}>
              {isPending ? "Working…" : "Re-provision"}
            </button>
            <button className="btn soft" type="button" onClick={handleDisconnectAgent} disabled={isPending}>
              Disconnect
            </button>
          </>
        ) : (
          <button className="btn soft" type="button" onClick={handleProvisionAgent} disabled={isPending}>
            {isPending ? "Setting up…" : "Set up"}
          </button>
        )}
      </div>
      {status.agentStatus === "error" && status.lastError && (
        <p className="err" role="alert" style={{ marginTop: 8 }}>
          {status.lastError}
        </p>
      )}
      {error && (
        <p className="err" role="alert" style={{ marginTop: 8 }}>
          {error}
        </p>
      )}
      {status.agentStatus === "active" && (
        <div style={{ marginTop: 10 }}>
          <WebCallTest />
        </div>
      )}
    </div>
  );
}
