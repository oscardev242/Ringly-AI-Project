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
  minPlanId,
  benefits,
  onClose,
}: {
  open: boolean;
  featureName: string;
  reasonText: string;
  minPlanId: PlanId;
  benefits: string[];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const minPlan = getPlan(minPlanId);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="upgrade-popup-title">
      <h2 id="upgrade-popup-title">{featureName}</h2>
      <p className="sub" style={{ marginBottom: 4 }}>{reasonText}</p>
      {minPlan.monthlyPrice !== null ? (
        <p style={{ margin: "4px 0 14px" }}>
          Upgrade to <b>{minPlan.name}</b> (${minPlan.monthlyPrice}/month) to unlock this.
        </p>
      ) : (
        <p style={{ margin: "4px 0 14px" }}>
          This is available on the <b>{minPlan.name}</b> plan — contact sales to arrange it.
        </p>
      )}
      {benefits.length > 0 && (
        <ul style={{ margin: "0 0 18px", paddingLeft: 20, display: "grid", gap: 6 }}>
          {benefits.map((b) => (
            <li key={b} className="sub" style={{ color: "var(--ink)" }}>
              {b}
            </li>
          ))}
        </ul>
      )}
      <div className="row end" style={{ gap: 10 }}>
        <a className="btn soft" href="/billing">
          View all plans
        </a>
        <a
          className="btn"
          href={minPlan.monthlyPrice !== null ? `/billing?target=${minPlan.id}` : "/billing#contact-sales"}
        >
          {minPlan.monthlyPrice !== null ? `Upgrade to ${minPlan.name}` : "Contact sales"}
        </a>
        <button type="button" className="btn soft" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
