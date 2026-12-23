"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  listCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  getCustomerCallHistory,
  getCustomerBookings,
  setCustomerValueTier,
  type CustomerRow,
  type CustomerCallRow,
  type CustomerBookingRow,
  type CustomerInput,
} from "@/lib/actions/customers";
import { getCustomerConsent, type CustomerConsentSummary } from "@/lib/actions/consent";
import { SmsConsentFields } from "@/components/sms-consent-fields";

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

function ValueTierChip({ customer }: { customer: CustomerRow }) {
  return (
    <span className={VALUE_TIER_CHIP_CLASS[customer.valueTier]} title={customer.valueTierReason ?? undefined}>
      {VALUE_TIER_LABELS[customer.valueTier]}
      {customer.valueTierOverride ? " (set)" : ""}
    </span>
  );
}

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

function emptyInput(): CustomerInput {
  return {
    name: "",
    phone: "",
    email: "",
    status: "lead",
    notes: "",
    smsConsentTransactional: false,
    smsConsentMarketing: false,
  };
}

export function CustomersClient({
  initialCustomers,
  canManage,
  businessName,
}: {
  initialCustomers: CustomerRow[];
  canManage: boolean;
  businessName: string;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [isPending, startTransition] = useTransition();
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRow | null>(null);
  const [form, setForm] = useState<CustomerInput>(emptyInput());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailCalls, setDetailCalls] = useState<CustomerCallRow[] | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailBookings, setDetailBookings] = useState<CustomerBookingRow[] | null>(null);
  const [detailBookingsError, setDetailBookingsError] = useState<string | null>(null);
  const [detailConsent, setDetailConsent] = useState<CustomerConsentSummary | null>(null);
  const [formConsent, setFormConsent] = useState<CustomerConsentSummary | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialogOpen && !dialog.open) dialog.showModal();
    else if (!dialogOpen && dialog.open) dialog.close();
  }, [dialogOpen]);

  useEffect(() => {
    const handle = setTimeout(() => {
      startTransition(async () => {
        const result = await listCustomers(search);
        if ("error" in result) {
          setLoadError(result.error);
          return;
        }
        setLoadError(null);
        setCustomers(result);
      });
    }, 250);
    return () => clearTimeout(handle);
  }, [search]);

  function openAdd() {
    setEditing(null);
    setForm(emptyInput());
    setFormError(null);
    setFormConsent(null);
    setDialogOpen(true);
  }

  function openEdit(c: CustomerRow) {
    setEditing(c);
    setForm({
      name: c.name ?? "",
      phone: c.phone ?? "",
      email: c.email ?? "",
      status: c.status,
      notes: c.notes ?? "",
      smsConsentTransactional: false,
      smsConsentMarketing: false,
    });
    setFormError(null);
    setFormConsent(null);
    startTransition(async () => {
      const result = await getCustomerConsent(c.id);
      if (!("error" in result)) setFormConsent(result);
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const result = editing
      ? await updateCustomer(editing.id, form)
      : await createCustomer(form);
    setSaving(false);

    if (result && "error" in result) {
      setFormError(result.error);
      return;
    }
    setDialogOpen(false);
    startTransition(async () => {
      const refreshed = await listCustomers(search);
      if (!("error" in refreshed)) setCustomers(refreshed);
    });
  }

  async function handleValueTierChange(id: string, tier: "high" | "standard" | "low") {
    const result = await setCustomerValueTier(id, tier);
    if (result && "error" in result) {
      setLoadError(result.error);
      return;
    }
    startTransition(async () => {
      const refreshed = await listCustomers(search);
      if (!("error" in refreshed)) setCustomers(refreshed);
    });
  }

  async function handleDelete(id: string) {
    const result = await deleteCustomer(id);
    if (result && "error" in result) {
      setLoadError(result.error);
      return;
    }
    if (detailId === id) setDetailId(null);
    startTransition(async () => {
      const refreshed = await listCustomers(search);
      if (!("error" in refreshed)) setCustomers(refreshed);
    });
  }

  function openDetail(id: string) {
    setDetailId(id);
    setDetailCalls(null);
    setDetailError(null);
    setDetailBookings(null);
    setDetailBookingsError(null);
    setDetailConsent(null);
    startTransition(async () => {
      const [calls, bookings, consent] = await Promise.all([
        getCustomerCallHistory(id),
        getCustomerBookings(id),
        getCustomerConsent(id),
      ]);
      if ("error" in calls) {
        setDetailError(calls.error);
      } else {
        setDetailCalls(calls);
      }
      if ("error" in bookings) {
        setDetailBookingsError(bookings.error);
      } else {
        setDetailBookings(bookings);
      }
      if (!("error" in consent)) setDetailConsent(consent);
    });
  }

  const detailCustomer = customers.find((c) => c.id === detailId) ?? null;

  return (
    <>
      <section className="card">
        <div className="row" style={{ marginBottom: 8, justifyContent: "space-between" }}>
          <div className="search">
            <input
              type="search"
              aria-label="Search customers"
              placeholder="Search by name, number or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {canManage && (
            <button type="button" className="btn" onClick={openAdd}>
              Add customer
            </button>
          )}
        </div>
        {loadError && (
          <p className="err" role="alert">
            {loadError}
          </p>
        )}
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Contact</th>
                <th>Last heard from</th>
                <th>Messages</th>
                <th>Bookings</th>
                <th>Value</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 8 : 7}>
                    {isPending
                      ? "Searching…"
                      : search
                        ? "No customers match that search."
                        : "No customers yet. Add one, or they'll show up here the first time Ringly takes a call, text or email."}
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <button type="button" className="link" onClick={() => openDetail(c.id)}>
                        {c.name || "Unnamed"}
                      </button>
                      {c.isReturning && (
                        <span className="chip" style={{ marginLeft: 6 }} title="Has called or booked before">
                          Returning
                        </span>
                      )}
                    </td>
                    <td>{STATUS_LABELS[c.status] ?? c.status}</td>
                    <td>
                      {formatPhoneNumber(c.phone)}
                      {c.email ? ` · ${c.email}` : ""}
                    </td>
                    <td>{formatDate(c.lastHeardFrom)}</td>
                    <td>{c.messageCount}</td>
                    <td>{c.bookingCount > 0 ? c.bookingCount : "—"}</td>
                    <td>
                      <ValueTierChip customer={c} />
                    </td>
                    {canManage && (
                      <td>
                        <button type="button" className="link" onClick={() => openEdit(c)}>
                          Edit
                        </button>{" "}
                        ·{" "}
                        <button type="button" className="link" onClick={() => handleDelete(c.id)}>
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {detailCustomer && (
        <section className="card" style={{ marginTop: 18 }}>
          <div className="split">
            <div>
              <h2>
                {detailCustomer.name || "Unnamed"}
                {detailCustomer.isReturning && (
                  <span className="chip" style={{ marginLeft: 8 }}>
                    Returning
                  </span>
                )}
              </h2>
              <p className="sub" style={{ margin: 0 }}>
                {formatPhoneNumber(detailCustomer.phone)}
                {detailCustomer.email ? ` · ${detailCustomer.email}` : ""}
                {" · "}
                {STATUS_LABELS[detailCustomer.status] ?? detailCustomer.status}
              </p>
            </div>
            <button type="button" className="link" onClick={() => setDetailId(null)}>
              Close
            </button>
          </div>
          {detailCustomer.notes && <p style={{ marginTop: 8 }}>{detailCustomer.notes}</p>}

          <div className="row" style={{ marginTop: 12, alignItems: "center", gap: 10 }}>
            <ValueTierChip customer={detailCustomer} />
            <span className="sub" style={{ margin: 0 }}>{detailCustomer.valueTierReason}</span>
          </div>
          {canManage && (
            <label className="field" style={{ marginTop: 8, maxWidth: 220 }}>
              <span>Override value tier</span>
              <select
                value={detailCustomer.valueTier}
                onChange={(e) =>
                  handleValueTierChange(detailCustomer.id, e.target.value as "high" | "standard" | "low")
                }
              >
                <option value="high">High value</option>
                <option value="standard">Standard</option>
                <option value="low">Lower value</option>
              </select>
            </label>
          )}

          <h3 style={{ marginTop: 18 }}>SMS consent</h3>
          {!detailConsent && <p className="empty">Loading…</p>}
          {detailConsent && (
            <>
              <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                <span className={detailConsent.transactional ? "chip ok" : "chip off"}>
                  Transactional: {detailConsent.transactional ? "Consented" : "Not consented"}
                </span>
                <span className={detailConsent.marketing ? "chip ok" : "chip off"}>
                  Marketing: {detailConsent.marketing ? "Consented" : "Not consented"}
                </span>
                {detailConsent.smsOptOut && <span className="chip off">Opted out (STOP)</span>}
              </div>
              {detailConsent.history.length > 0 && (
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
                      {detailConsent.history.map((h) => (
                        <tr key={h.id}>
                          <td>{h.consentType}</td>
                          <td>
                            {h.status === "granted" ? "Granted" : `Revoked${h.revokedReason ? ` (${h.revokedReason})` : ""}`}
                          </td>
                          <td>{formatDate(h.status === "granted" ? h.consentGivenAt : h.revokedAt)}</td>
                          <td>{h.consentSource}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {detailConsent.history.length === 0 && <p className="empty">No SMS consent recorded yet.</p>}
            </>
          )}

          <h3 style={{ marginTop: 18 }}>Bookings</h3>
          {detailBookingsError && (
            <p className="err" role="alert">
              {detailBookingsError}
            </p>
          )}
          {!detailBookingsError && detailBookings === null && <p className="empty">Loading…</p>}
          {!detailBookingsError && detailBookings && detailBookings.length === 0 && (
            <p className="empty">No bookings for this customer yet.</p>
          )}
          {!detailBookingsError && detailBookings && detailBookings.length > 0 && (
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
                  {detailBookings.map((booking) => (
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

          <h3 style={{ marginTop: 18 }}>Conversation history</h3>
          {detailError && (
            <p className="err" role="alert">
              {detailError}
            </p>
          )}
          {!detailError && detailCalls === null && <p className="empty">Loading…</p>}
          {!detailError && detailCalls && detailCalls.length === 0 && (
            <p className="empty">No calls from this number yet.</p>
          )}
          {!detailError && detailCalls && detailCalls.length > 0 && (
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
                  {detailCalls.map((call) => (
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
        </section>
      )}

      <dialog ref={dialogRef} onClose={() => setDialogOpen(false)} aria-label={editing ? "Edit customer" : "Add customer"}>
        <form onSubmit={handleSubmit}>
          <h2>{editing ? "Edit customer" : "Add customer"}</h2>
          <label className="field">
            <span>Name</span>
            <input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
              autoFocus
            />
          </label>
          <label className="field">
            <span>Phone</span>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="+15551234567"
            />
          </label>
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </label>
          <label className="field">
            <span>Status</span>
            <select
              value={form.status}
              onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as CustomerInput["status"] }))}
            >
              <option value="lead">Lead</option>
              <option value="active">Active</option>
              <option value="past">Past customer</option>
            </select>
          </label>
          <label className="field">
            <span>Notes</span>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </label>
          {form.phone?.trim() && (
            <div style={{ marginTop: 14 }}>
              <SmsConsentFields
                businessName={businessName}
                transactional={form.smsConsentTransactional ?? false}
                marketing={form.smsConsentMarketing ?? false}
                onChangeTransactional={(checked) => setForm((f) => ({ ...f, smsConsentTransactional: checked }))}
                onChangeMarketing={(checked) => setForm((f) => ({ ...f, smsConsentMarketing: checked }))}
                alreadyGranted={
                  formConsent
                    ? { transactional: !!formConsent.transactional, marketing: !!formConsent.marketing }
                    : undefined
                }
              />
            </div>
          )}
          {formError && (
            <p className="err" role="alert">
              {formError}
            </p>
          )}
          <div className="row end">
            <button type="button" className="btn soft" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button className="btn" type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add customer"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
