"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  changePlan,
  cancelSubscription,
  resumeSubscription,
  createBillingPortalSession,
  createUpgradeCheckoutSession,
  deleteBusinessAccount,
  type BillingOverview,
} from "@/lib/actions/billing";
import { PLANS, isPlanId, isPaidPlanId, type PaidPlanId } from "@/lib/plans";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-AU", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatMoney(amount: number): string {
  return `A$${amount.toLocaleString()}`;
}

const STATUS_DISPLAY: Record<string, { label: string; tone: "ok" | "bad" | "off" }> = {
  active: { label: "Active", tone: "ok" },
  past_due: { label: "Payment past due", tone: "bad" },
  unpaid: { label: "Unpaid", tone: "bad" },
  incomplete: { label: "Incomplete", tone: "bad" },
  incomplete_expired: { label: "Incomplete", tone: "bad" },
  canceled: { label: "Canceled", tone: "off" },
  paused: { label: "Paused", tone: "off" },
};

function FeatureRow({ label, unlocked }: { label: string; unlocked: boolean }) {
  return (
    <li className="row" style={{ justifyContent: "space-between" }}>
      <span className="sub">{label}</span>
      <span className={`chip ${unlocked ? "ok" : "off"}`}>{unlocked ? "Included" : "Locked"}</span>
    </li>
  );
}

export function BillingClient({ overview }: { overview: BillingOverview }) {
  const {
    isOwner,
    planId,
    isFree,
    subscriptionStatus,
    cancelAtPeriodEnd,
    currentPeriodEnd,
    hasPaymentMethod,
    usageMinutes,
    calendarConnectionsUsed,
    phoneConnectionsUsed,
    entitlements,
    availablePlans,
  } = overview;

  const router = useRouter();
  const plan = PLANS.find((p) => p.id === planId);
  const status = STATUS_DISPLAY[subscriptionStatus] ?? { label: subscriptionStatus, tone: "off" as const };
  const includedMinutes = plan?.includedMinutes ?? null;
  const usagePct = includedMinutes ? Math.min(100, Math.round((usageMinutes / includedMinutes) * 100)) : 0;
  const remainingMinutes = includedMinutes !== null ? Math.max(0, includedMinutes - usageMinutes) : null;
  const minutesCap = plan?.minutesCap ?? null;
  const capPct = minutesCap ? Math.min(100, Math.round((usageMinutes / minutesCap) * 100)) : 0;
  const remainingCapMinutes = minutesCap !== null ? Math.max(0, minutesCap - usageMinutes) : null;

  const [portalPending, setPortalPending] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  async function openPortal() {
    setPortalError(null);
    setPortalPending(true);
    const result = await createBillingPortalSession();
    setPortalPending(false);
    if ("error" in result) {
      setPortalError(result.error);
      return;
    }
    window.location.href = result.url;
  }

  // ---- Change plan ----
  const [targetPlanId, setTargetPlanId] = useState<PaidPlanId | null>(null);
  const [changePending, setChangePending] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const changeDialogRef = useRef<HTMLDialogElement>(null);
  const [upgradePending, setUpgradePending] = useState<PaidPlanId | null>(null);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = changeDialogRef.current;
    if (!dialog) return;
    if (targetPlanId && !dialog.open) {
      setChangeError(null);
      dialog.showModal();
    } else if (!targetPlanId && dialog.open) {
      dialog.close();
    }
  }, [targetPlanId]);

  async function confirmChangePlan() {
    if (!targetPlanId) return;
    setChangePending(true);
    const result = await changePlan(targetPlanId);
    setChangePending(false);
    if ("error" in result) {
      setChangeError(result.error);
      return;
    }
    setTargetPlanId(null);
    window.location.reload();
  }

  // Free has no existing subscription to prorate against, so picking a
  // plan goes straight to Stripe Checkout instead of the change-plan
  // confirmation dialog used for paid-to-paid switches.
  async function startUpgrade(newPlanId: PaidPlanId) {
    setUpgradeError(null);
    setUpgradePending(newPlanId);
    const result = await createUpgradeCheckoutSession(newPlanId);
    setUpgradePending(null);
    if ("error" in result) {
      setUpgradeError(result.error);
      return;
    }
    window.location.href = result.url;
  }

  const targetPlan = availablePlans.find((p) => p.id === targetPlanId);

  // An upgrade popup elsewhere in the dashboard links here as
  // /billing?target=<planId> — land on this page and the right flow (free
  // checkout vs. paid-to-paid change) opens automatically, so "Upgrade to
  // X" is genuinely one click, not a second manual plan pick.
  const searchParams = useSearchParams();
  useEffect(() => {
    const target = searchParams.get("target");
    if (!target || !isPlanId(target) || !isPaidPlanId(target)) return;
    if (target === planId) return;
    if (isFree) startUpgrade(target);
    else setTargetPlanId(target);
    router.replace("/billing", { scroll: false });
    // Intentionally runs once on mount against the initial URL's query —
    // not on every searchParams change, since router.replace above clears it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Cancel / resume ----
  const [showCancel, setShowCancel] = useState(false);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [resumePending, setResumePending] = useState(false);
  const cancelDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = cancelDialogRef.current;
    if (!dialog) return;
    if (showCancel && !dialog.open) {
      setCancelError(null);
      dialog.showModal();
    } else if (!showCancel && dialog.open) {
      dialog.close();
    }
  }, [showCancel]);

  async function confirmCancel() {
    setCancelPending(true);
    const result = await cancelSubscription();
    setCancelPending(false);
    if ("error" in result) {
      setCancelError(result.error);
      return;
    }
    setShowCancel(false);
    window.location.reload();
  }

  async function handleResume() {
    setResumePending(true);
    const result = await resumeSubscription();
    setResumePending(false);
    if ("error" in result) {
      setCancelError(result.error);
      return;
    }
    window.location.reload();
  }

  // ---- Delete account ----
  const [showDelete, setShowDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (showDelete && !dialog.open) {
      setDeleteError(null);
      setDeleteConfirmText("");
      dialog.showModal();
    } else if (!showDelete && dialog.open) {
      dialog.close();
    }
  }, [showDelete]);

  async function confirmDelete() {
    setDeletePending(true);
    const result = await deleteBusinessAccount(deleteConfirmText);
    setDeletePending(false);
    if ("error" in result) {
      setDeleteError(result.error);
      return;
    }
    router.push("/login");
  }

  return (
    <>
      <div className="g2 wide">
        <div className="stack">
          <section className="card">
            <div className="split">
              <div>
                <h2>
                  {plan?.name ?? planId} plan
                  {plan?.monthlyPrice != null ? ` · ${plan.monthlyPrice === 0 ? "Free" : `${formatMoney(plan.monthlyPrice)}/mo`}` : ""}
                </h2>
                <p className="sub" style={{ marginTop: 6 }}>
                  {isFree
                    ? "No card on file — upgrade any time."
                    : cancelAtPeriodEnd
                      ? `Your subscription ends ${formatDate(currentPeriodEnd)}.`
                      : currentPeriodEnd
                        ? `Renews ${formatDate(currentPeriodEnd)}.`
                        : null}
                </p>
              </div>
              <span className={`chip ${status.tone}`}>{status.label}</span>
            </div>
          </section>

          <section className="card">
            <h2>Usage this period</h2>
            {minutesCap !== null ? (
              <>
                <div className="split" style={{ marginTop: 14 }}>
                  <span className="sub">
                    <span className="num">{usageMinutes.toLocaleString()}</span> of{" "}
                    <span className="num">{minutesCap.toLocaleString()}</span> minutes used
                  </span>
                  <span className="sub num">{remainingCapMinutes?.toLocaleString()} left</span>
                </div>
                <div className="meter" style={{ marginTop: 10 }}>
                  <i style={{ width: `${capPct}%` }} />
                </div>
                {remainingCapMinutes === 0 && (
                  <p className="err" role="alert" style={{ marginTop: 10 }}>
                    You&apos;ve used all {minutesCap} minutes included on the Free plan this month. New calls
                    won&apos;t be answered until next month, or until you upgrade.
                  </p>
                )}
              </>
            ) : includedMinutes !== null ? (
              <>
                <div className="split" style={{ marginTop: 14 }}>
                  <span className="sub">
                    <span className="num">{usageMinutes.toLocaleString()}</span> of{" "}
                    <span className="num">{includedMinutes.toLocaleString()}</span> minutes used
                  </span>
                  <span className="sub num">{remainingMinutes?.toLocaleString()} left</span>
                </div>
                <div className="meter" style={{ marginTop: 10 }}>
                  <i style={{ width: `${usagePct}%` }} />
                </div>
              </>
            ) : (
              <p className="sub" style={{ marginTop: 14 }}>
                <span className="num">{usageMinutes.toLocaleString()}</span> minutes used — custom plan, no fixed
                monthly cap.
              </p>
            )}
          </section>

          <section className="card">
            <h2>Connections &amp; features</h2>
            <div className="g2" style={{ marginTop: 14 }}>
              <div>
                <div className="split">
                  <span className="sub">Calendar connections</span>
                  <span className="sub num">
                    {calendarConnectionsUsed}
                    {entitlements.calendarLimit !== null ? ` / ${entitlements.calendarLimit}` : " (unlimited)"}
                  </span>
                </div>
                {entitlements.calendarLimit !== null && (
                  <div className="meter" style={{ marginTop: 8 }}>
                    <i
                      style={{
                        width: `${Math.min(100, Math.round((calendarConnectionsUsed / Math.max(1, entitlements.calendarLimit)) * 100))}%`,
                      }}
                    />
                  </div>
                )}
              </div>
              <div>
                <div className="split">
                  <span className="sub">Phone number connections</span>
                  <span className="sub num">
                    {phoneConnectionsUsed}
                    {entitlements.phoneLimit !== null ? ` / ${entitlements.phoneLimit}` : " (unlimited)"}
                  </span>
                </div>
                {entitlements.phoneLimit !== null && (
                  <div className="meter" style={{ marginTop: 8 }}>
                    <i
                      style={{
                        width: `${Math.min(100, Math.round((phoneConnectionsUsed / Math.max(1, entitlements.phoneLimit)) * 100))}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
            <ul style={{ margin: "18px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
              <FeatureRow label="Custom voice-agent creation" unlocked={entitlements.customVoiceAgents} />
              <FeatureRow label="Priority customer support" unlocked={entitlements.prioritySupport} />
              <FeatureRow label="Custom-built metrics and analytics" unlocked={entitlements.customAnalytics} />
              <FeatureRow label="Custom business portal" unlocked={entitlements.customPortal} />
            </ul>
          </section>

          <section className="card">
            <h2>{isFree ? "Upgrade" : "Change plan"}</h2>
            <div className="g3" style={{ marginTop: 14 }}>
              {availablePlans.map((p) => {
                const isCurrent = p.id === planId;
                return (
                  <div key={p.id} className="card" style={{ padding: 16 }}>
                    <h2 style={{ fontSize: 18 }}>{p.name}</h2>
                    <p className="sub" style={{ marginTop: 4 }}>
                      {p.monthlyPrice != null ? `${formatMoney(p.monthlyPrice)}/mo` : "Custom"}
                    </p>
                    <p className="sub" style={{ marginTop: 4 }}>
                      {p.includedMinutes?.toLocaleString()} minutes
                    </p>
                    <button
                      className={`btn ${isCurrent ? "soft" : ""}`}
                      type="button"
                      disabled={isCurrent || !isOwner || upgradePending === p.id}
                      onClick={() =>
                        isFree ? startUpgrade(p.id as PaidPlanId) : setTargetPlanId(p.id as PaidPlanId)
                      }
                      style={{ marginTop: 14, width: "100%" }}
                    >
                      {isCurrent
                        ? "Current plan"
                        : upgradePending === p.id
                          ? "Starting checkout…"
                          : isFree
                            ? `Upgrade to ${p.name}`
                            : `Switch to ${p.name}`}
                    </button>
                  </div>
                );
              })}
            </div>
            {upgradeError && (
              <p className="err" role="alert" style={{ marginTop: 14 }}>
                {upgradeError}
              </p>
            )}
            {!isOwner && (
              <p className="sub" style={{ marginTop: 14 }}>
                Only the business owner can change the plan.
              </p>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <h2>Billing</h2>
            <p className="sub" style={{ marginTop: 6 }}>
              {isFree
                ? "No payment method — the Free plan never charges a card."
                : hasPaymentMethod
                  ? "Payment method on file."
                  : "No payment method on file yet."}
            </p>
            {!isFree && (
              <button
                className="btn"
                type="button"
                onClick={openPortal}
                disabled={portalPending || !isOwner}
                style={{ marginTop: 14, width: "100%" }}
              >
                {portalPending ? "Opening…" : "Manage payment methods and invoices"}
              </button>
            )}
            {portalError && (
              <p className="err" role="alert">
                {portalError}
              </p>
            )}
            {!isOwner && (
              <p className="sub" style={{ marginTop: 10 }}>
                Only the business owner can manage billing.
              </p>
            )}
          </section>

          <section className="card">
            <h2>Subscription</h2>
            {isFree ? (
              <p className="sub" style={{ marginTop: 6 }}>
                You&apos;re on the Free plan — there&apos;s no subscription to cancel. Upgrade any time from the
                panel on the left.
              </p>
            ) : cancelAtPeriodEnd ? (
              <>
                <p className="sub" style={{ marginTop: 6 }}>
                  Your subscription is set to end on {formatDate(currentPeriodEnd)}. You&apos;ll keep access until
                  then.
                </p>
                <button
                  className="btn soft"
                  type="button"
                  onClick={handleResume}
                  disabled={resumePending || !isOwner}
                  style={{ marginTop: 14, width: "100%" }}
                >
                  {resumePending ? "Resuming…" : "Resume subscription"}
                </button>
              </>
            ) : (
              <>
                <p className="sub" style={{ marginTop: 6 }}>
                  Cancel any time. You&apos;ll keep access until the end of your current billing period.
                </p>
                <button
                  className="btn soft"
                  type="button"
                  onClick={() => setShowCancel(true)}
                  disabled={!isOwner}
                  style={{ marginTop: 14, width: "100%" }}
                >
                  Cancel subscription
                </button>
              </>
            )}
          </section>

          <section className="card">
            <h2>Delete account</h2>
            <p className="sub" style={{ marginTop: 6 }}>
              Permanently deletes this business, its subscription, phone number, AI receptionist and all data. This
              can&apos;t be undone.
            </p>
            <button
              className="btn danger soft"
              type="button"
              onClick={() => setShowDelete(true)}
              disabled={!isOwner}
              style={{ marginTop: 14, width: "100%" }}
            >
              Delete account
            </button>
            {!isOwner && (
              <p className="sub" style={{ marginTop: 10 }}>
                Only the business owner can delete this account.
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Change plan confirmation */}
      <dialog ref={changeDialogRef} onClose={() => setTargetPlanId(null)} aria-label="Confirm plan change">
        <h2>Switch to {targetPlan?.name}?</h2>
        <p className="sub" style={{ marginTop: 10 }}>
          You&apos;ll move from {plan?.name} ({plan?.monthlyPrice != null ? formatMoney(plan.monthlyPrice) : "—"}/mo)
          to {targetPlan?.name} ({targetPlan?.monthlyPrice != null ? formatMoney(targetPlan.monthlyPrice) : "—"}/mo).
          Stripe will charge or credit you a prorated amount immediately.
        </p>
        {changeError && (
          <p className="err" role="alert">
            {changeError}
          </p>
        )}
        <div className="row end" style={{ marginTop: 18 }}>
          <button
            type="button"
            className="btn soft"
            onClick={() => setTargetPlanId(null)}
            disabled={changePending}
          >
            Cancel
          </button>
          <button className="btn" type="button" onClick={confirmChangePlan} disabled={changePending}>
            {changePending ? "Switching…" : "Confirm switch"}
          </button>
        </div>
      </dialog>

      {/* Cancel confirmation */}
      <dialog ref={cancelDialogRef} onClose={() => setShowCancel(false)} aria-label="Confirm cancellation">
        <h2>Cancel your subscription?</h2>
        <p className="sub" style={{ marginTop: 10 }}>
          You&apos;ll keep full access until {formatDate(currentPeriodEnd)}. After that, your business and its data
          stay in place but Ringly will stop answering calls until you resubscribe.
        </p>
        {cancelError && (
          <p className="err" role="alert">
            {cancelError}
          </p>
        )}
        <div className="row end" style={{ marginTop: 18 }}>
          <button type="button" className="btn soft" onClick={() => setShowCancel(false)} disabled={cancelPending}>
            Keep subscription
          </button>
          <button className="btn soft danger" type="button" onClick={confirmCancel} disabled={cancelPending}>
            {cancelPending ? "Canceling…" : "Cancel subscription"}
          </button>
        </div>
      </dialog>

      {/* Delete account confirmation */}
      <dialog ref={deleteDialogRef} onClose={() => setShowDelete(false)} aria-label="Confirm account deletion">
        <h2>Delete {overview.businessName}?</h2>
        <p className="sub" style={{ marginTop: 10 }}>
          This immediately cancels your Stripe subscription, releases your phone number, removes your AI
          receptionist, and permanently deletes every record for this business — calls, customers, knowledge,
          appointments and your own account. This can&apos;t be undone.
        </p>
        <label className="field">
          <span>Type &quot;{overview.businessName}&quot; to confirm</span>
          <input
            type="text"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            autoComplete="off"
          />
        </label>
        {deleteError && (
          <p className="err" role="alert">
            {deleteError}
          </p>
        )}
        <div className="row end" style={{ marginTop: 18 }}>
          <button type="button" className="btn soft" onClick={() => setShowDelete(false)} disabled={deletePending}>
            Keep account
          </button>
          <button
            className="btn soft danger"
            type="button"
            onClick={confirmDelete}
            disabled={deletePending || deleteConfirmText.trim() !== overview.businessName.trim()}
          >
            {deletePending ? "Deleting…" : "Permanently delete"}
          </button>
        </div>
      </dialog>
    </>
  );
}
