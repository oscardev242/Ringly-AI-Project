"use client";

import { useEffect, useState } from "react";
import {
  getCustomerCallHistory,
  getCustomerBookings,
  setCustomerValueTier,
  type CustomerCallRow,
  type CustomerBookingRow,
  type CustomerRow,
} from "@/lib/actions/customers";
import { getCustomerConsent, type CustomerConsentSummary } from "@/lib/actions/consent";

const STATUS_LABELS: Record<string, string> = {
  lead: "Lead",
  active: "Active",
  past: "Past customer",
};

const VALUE_TIER_LABELS: Record<CustomerRow["valueTier"], string> = {
  high: "High value",
  standard: "Standard",
  low: "Lower value",
  unknown: "Not yet classified",
};

const VALUE_TIER_CHIP_CLASS: Record<CustomerRow["valueTier"], string> = {
  high: "chip ok",
  standard: "chip",
  low: "chip off",
  unknown: "chip",
};

function formatPhoneNumber(e164: string | null): string {
  if (!e164) return "—";
  const match = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function CustomerDetailsModal({
  customer,
  canManage,
  onClose,
  onRemove,
}: {
  customer: CustomerRow;
  canManage: boolean;
  onClose: () => void;
  onRemove: () => void;
}) {
  const [removing, setRemoving] = useState(false);
  const [calls, setCalls] = useState<CustomerCallRow[] | null>(null);
  const [callsError, setCallsError] = useState<string | null>(null);
  const [bookings, setBookings] = useState<CustomerBookingRow[] | null>(null);
  const [bookingsError, setBookingsError] = useState<string | null>(null);
  const [consent, setConsent] = useState<CustomerConsentSummary | null>(null);
  const [valueTier, setValueTier] = useState(customer.valueTier);

  // Parented with key={customer.id} (see customers-client.tsx) so opening a
  // different customer remounts this modal instead of needing a reset here.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [callsRes, bookingsRes, consentRes] = await Promise.all([
        getCustomerCallHistory(customer.id),
        getCustomerBookings(customer.id),
        getCustomerConsent(customer.id),
      ]);
      if (cancelled) return;
      if ("error" in callsRes) setCallsError(callsRes.error);
      else setCalls(callsRes);
      if ("error" in bookingsRes) setBookingsError(bookingsRes.error);
      else setBookings(bookingsRes);
      if (!("error" in consentRes)) setConsent(consentRes);
    })();
    return () => {
      cancelled = true;
    };
  }, [customer.id]);

  async function handleValueTierChange(tier: "high" | "standard" | "low") {
    setValueTier(tier);
    await setCustomerValueTier(customer.id, tier);
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="split">
          <div>
            <h2>{customer.name || "Unnamed"}</h2>
            <p className="sub" style={{ margin: 0 }}>
              {formatPhoneNumber(customer.phone)}
              {customer.email ? ` · ${customer.email}` : ""}
              {" · "}
              {STATUS_LABELS[customer.status] ?? customer.status}
            </p>
          </div>
          <button type="button" className="link" onClick={onClose}>
            Close
          </button>
        </div>
        {customer.notes && <p style={{ marginTop: 8 }}>{customer.notes}</p>}

        <div className="row" style={{ marginTop: 12, alignItems: "center", gap: 10 }}>
          <span className={VALUE_TIER_CHIP_CLASS[valueTier]} title={customer.valueTierReason ?? undefined}>
            {VALUE_TIER_LABELS[valueTier]}
          </span>
          <span className="sub" style={{ margin: 0 }}>
            {customer.valueTierReason}
          </span>
        </div>
        {canManage && (
          <label className="field" style={{ marginTop: 8, maxWidth: 220 }}>
            <span>Override value tier</span>
            <select value={valueTier} onChange={(e) => handleValueTierChange(e.target.value as "high" | "standard" | "low")}>
              <option value="high">High value</option>
              <option value="standard">Standard</option>
              <option value="low">Lower value</option>
            </select>
          </label>
        )}

        <h3 style={{ marginTop: 18 }}>SMS consent</h3>
        {!consent && <p className="empty">Loading…</p>}
        {consent && (
          <>
            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              <span className={consent.transactional ? "chip ok" : "chip off"}>
                Transactional: {consent.transactional ? "Consented" : "Not consented"}
              </span>
              <span className={consent.marketing ? "chip ok" : "chip off"}>
                Marketing: {consent.marketing ? "Consented" : "Not consented"}
              </span>
              {consent.smsOptOut && <span className="chip off">Opted out (STOP)</span>}
            </div>
            {consent.history.length > 0 && (
              <div className="scroll" style={{ marginTop: 10 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Status</th>
                      <th>When</th>
                      <th>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {consent.history.map((h) => (
                      <tr key={h.id}>
                        <td>{h.consentType}</td>
                        <td>{h.status === "granted" ? "Granted" : `Revoked${h.revokedReason ? ` (${h.revokedReason})` : ""}`}</td>
                        <td>{formatDate(h.status === "granted" ? h.consentGivenAt : h.revokedAt)}</td>
                        <td>{h.consentSource}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {consent.history.length === 0 && <p className="empty">No SMS consent recorded yet.</p>}
          </>
        )}

        <h3 style={{ marginTop: 18 }}>Bookings</h3>
        {bookingsError && (
          <p className="err" role="alert">
            {bookingsError}
          </p>
        )}
        {!bookingsError && bookings === null && <p className="empty">Loading…</p>}
        {!bookingsError && bookings && bookings.length === 0 && <p className="empty">No bookings for this customer yet.</p>}
        {!bookingsError && bookings && bookings.length > 0 && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Job</th>
                  <th>Location</th>
                  <th>Status</th>
                  <th>Booked by</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((booking) => (
                  <tr key={booking.id}>
                    <td>{formatDate(booking.startsAt)}</td>
                    <td>{booking.service ?? "—"}</td>
                    <td>{booking.location ?? "—"}</td>
                    <td>{booking.status === "cancelled" ? "Cancelled" : "Confirmed"}</td>
                    <td>{booking.bookedBy === "ringly" ? "AI receptionist" : "Staff"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h3 style={{ marginTop: 18 }}>Call history</h3>
        {callsError && (
          <p className="err" role="alert">
            {callsError}
          </p>
        )}
        {!callsError && calls === null && <p className="empty">Loading…</p>}
        {!callsError && calls && calls.length === 0 && <p className="empty">No calls from this number yet.</p>}
        {!callsError && calls && calls.length > 0 && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Direction</th>
                  <th>Status</th>
                  <th>Outcome</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((call) => (
                  <tr key={call.id}>
                    <td>{formatDate(call.startedAt ?? call.createdAt)}</td>
                    <td>{call.direction}</td>
                    <td>{call.status}</td>
                    <td>{call.outcome}</td>
                    <td>{call.summary ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canManage && (
          <button
            type="button"
            className="link"
            style={{ marginTop: 18, color: "var(--red)" }}
            disabled={removing}
            onClick={() => {
              setRemoving(true);
              onRemove();
            }}
          >
            {removing ? "Removing…" : "Remove this customer"}
          </button>
        )}
      </div>
    </div>
  );
}
