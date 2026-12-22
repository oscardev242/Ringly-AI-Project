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

function formatPhoneNumber(e164: string): string {
  const match = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

function PurchaseConfirm({
  number,
  numberType,
  onCancel,
  onPurchased,
}: {
  number: AvailableNumber;
  numberType: UsNumberType;
  onCancel: () => void;
  onPurchased: () => void;
}) {
  const [quote, setQuote] = useState<UsNumberPricing | { error: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [upgradePlanLimit, setUpgradePlanLimit] = useState<{ currentPlanId: PlanId; minPlanId: PlanId } | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getNumberPurchaseQuote(numberType).then(setQuote);
  }, [numberType]);

  function handleConfirm() {
    if (!quote || "error" in quote) return;
    setError(null);
    startTransition(async () => {
      const res = await claimNumber(number.phoneNumber, quote.monthlyRental, numberType);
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
      {numberType === "tollfree" && (
        <p className="sub" style={{ marginTop: 6 }}>
          Calls work immediately once connected. Texting from this number needs a separate SMS verification step —
          you can submit that from the phone numbers list below after purchase.
        </p>
      )}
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

export function PhoneConnectPanel({ status }: { status: PhoneStatus }) {
  const [open, setOpen] = useState(false);
  const [numberType, setNumberType] = useState<UsNumberType>("local");
  const [areaCode, setAreaCode] = useState("");
  const [results, setResults] = useState<AvailableNumber[] | null>(null);
  const [confirming, setConfirming] = useState<AvailableNumber | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSearch() {
    setError(null);
    setConfirming(null);
    startTransition(async () => {
      const res = await searchNumbers(areaCode, numberType);
      if ("error" in res) {
        setError(res.error);
        setResults(null);
      } else {
        setResults(res);
      }
    });
  }

  function handleProvisionAgent() {
    setError(null);
    startTransition(async () => {
      const res = await provisionRetellAgent();
      if (res?.error) setError(res.error);
    });
  }

  function handleDisconnectAgent() {
    startTransition(async () => {
      await disconnectRetellAgent();
    });
  }

  return (
    <div className="rows">
      <div className="conn">
        <span className="ico" aria-hidden="true">
          •
        </span>
        <div>
          <b>Business number</b>
          <br />
          <span className="sub">
            {status.phoneNumber ? formatPhoneNumber(status.phoneNumber) : "Not set up yet"}
          </span>
        </div>
        <div className="row">
          {status.phoneConnectionStatus === "connected" ? (
            <span className="chip ok">Connected</span>
          ) : (
            <button className="btn soft" type="button" onClick={() => setOpen((o) => !o)}>
              {open ? "Close" : "Find a number"}
            </button>
          )}
        </div>
      </div>

      <div className="conn">
        <span className="ico" aria-hidden="true">
          •
        </span>
        <div>
          <b>AI receptionist (Retell)</b>
          <br />
          <span className="sub">
            {status.agentStatus === "active"
              ? "Configured from this business's profile and hours"
              : status.agentStatus === "error"
                ? (status.lastError ?? "Something went wrong setting this up")
                : "Not set up yet"}
          </span>
        </div>
        <div className="row">
          {status.agentStatus === "active" ? (
            <>
              <span className="chip ok">Active</span>
              <button className="btn soft" type="button" onClick={handleProvisionAgent} disabled={isPending}>
                Re-provision
              </button>
              <button className="btn soft" type="button" onClick={handleDisconnectAgent} disabled={isPending}>
                Disconnect
              </button>
            </>
          ) : (
            <button className="btn soft" type="button" onClick={handleProvisionAgent} disabled={isPending}>
              Set up
            </button>
          )}
        </div>
      </div>

      {status.agentStatus === "active" && <WebCallTest />}

      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}

      {open && (
        <div className="card soft" style={{ padding: 16, marginTop: 4 }}>
          <p className="sub" style={{ marginBottom: 10 }}>
            Search for a US number. This only looks up what&apos;s available —
            nothing is purchased until you confirm a specific number and its
            price on the next step.
          </p>
          <div className="row" style={{ gap: 8, marginBottom: 10 }}>
            <label className="row" style={{ gap: 4 }}>
              <input
                type="radio"
                name="numberType"
                checked={numberType === "local"}
                onChange={() => {
                  setNumberType("local");
                  setResults(null);
                }}
              />
              Local
            </label>
            <label className="row" style={{ gap: 4 }}>
              <input
                type="radio"
                name="numberType"
                checked={numberType === "tollfree"}
                onChange={() => {
                  setNumberType("tollfree");
                  setResults(null);
                }}
              />
              Toll-free — for SMS
            </label>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {numberType === "local" && (
              <input
                type="text"
                inputMode="numeric"
                placeholder="e.g. 415"
                maxLength={3}
                value={areaCode}
                onChange={(e) => setAreaCode(e.target.value.replace(/\D/g, ""))}
                style={{ width: 90 }}
              />
            )}
            <button className="btn soft" type="button" onClick={handleSearch} disabled={isPending}>
              Search
            </button>
          </div>
          {results && (
            <div className="rows" style={{ marginTop: 10 }}>
              {results.length === 0 && <p className="sub">No numbers found for that area code.</p>}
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
                    <button
                      className="btn soft"
                      type="button"
                      onClick={() => setConfirming(n)}
                      disabled={isPending}
                    >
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
              numberType={numberType}
              onCancel={() => setConfirming(null)}
              onPurchased={() => {
                setConfirming(null);
                setOpen(false);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
