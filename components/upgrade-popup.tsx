"use client";

import { useEffect, useRef } from "react";
import { getPlan, type PlanId } from "@/lib/plans";

// A single, reusable "you need a higher plan for this" dialog — every
// restricted entry point in the dashboard (voice agents, calendar/phone
// limits, locked automations, custom analytics) opens this instead of
// rolling its own copy, so the upgrade experience stays consistent. Follows
// the same <dialog>/showModal pattern as AddAppointmentDialog and
// BillingClient's own dialogs.
export function UpgradePopup({
  open,
  featureName,
  reasonText,
  currentPlanId,
  minPlanId,
  benefits,
  onClose,
}: {
  open: boolean;
  featureName: string;
  reasonText: string;
  // The business's actual current plan — shown in the "Your plan" row so
  // the comparison is always correct for whoever is looking at it, not a
  // guess or a hardcoded default.
  currentPlanId: PlanId;
  minPlanId: PlanId;
  benefits: string[];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const currentPlan = getPlan(currentPlanId);
  const minPlan = getPlan(minPlanId);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="upgrade-popup-title" style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ background: "linear-gradient(90deg, var(--violet-dark), var(--violet))", padding: "24px 28px", position: "relative" }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="btn soft icon"
          style={{ position: "absolute", top: 16, right: 16, minHeight: 32, width: 32, height: 32, background: "rgba(255,255,255,0.15)", color: "#fff", boxShadow: "none" }}
        >
          ×
        </button>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            background: "rgba(255,255,255,0.15)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 14,
            color: "#fff",
            fontSize: 18,
          }}
          aria-hidden
        >
          🔒
        </div>
        <h2 id="upgrade-popup-title" style={{ margin: 0, color: "#fff" }}>
          Upgrade to use {featureName}
        </h2>
        <p style={{ margin: "8px 0 0", color: "rgba(255,255,255,0.85)" }}>{reasonText}</p>
      </div>

      <div style={{ padding: "22px 28px 28px" }}>
        <div style={{ border: "1px solid var(--line)", borderRadius: 14, overflow: "hidden", marginBottom: 20 }}>
          <div className="row" style={{ justifyContent: "space-between", padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
            <div>
              <p className="sub" style={{ margin: 0 }}>Your plan</p>
              <b>{currentPlan.name}</b>
            </div>
            <span className="sub" style={{ margin: 0 }}>Not included</span>
          </div>
          <div className="row" style={{ justifyContent: "space-between", padding: "14px 16px" }}>
            <div>
              <p className="sub" style={{ margin: 0 }}>Upgrade to</p>
              <b>
                {minPlan.name}
                {minPlan.monthlyPrice !== null ? `, $${minPlan.monthlyPrice} a month` : ""}
              </b>
            </div>
            <span style={{ color: "var(--violet)", fontWeight: 600 }}>✓ Included</span>
          </div>
        </div>

        {benefits.length > 0 && (
          <ul style={{ margin: "0 0 18px", paddingLeft: 20, display: "grid", gap: 6 }}>
            {benefits.map((b) => (
              <li key={b} className="sub" style={{ color: "var(--ink)" }}>
                {b}
              </li>
            ))}
          </ul>
        )}

        <div className="row" style={{ gap: 10 }}>
          <a
            className="btn"
            style={{ flex: 1 }}
            href={minPlan.monthlyPrice !== null ? `/billing?target=${minPlan.id}` : "/billing#contact-sales"}
          >
            {minPlan.monthlyPrice !== null ? "Upgrade in Billing" : "Contact sales"}
          </a>
          <button type="button" className="btn soft" onClick={onClose}>
            Not now
          </button>
        </div>
      </div>
    </dialog>
  );
}
