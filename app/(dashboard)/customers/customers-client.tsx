"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  createCustomer,
  deleteCustomer,
  listCustomers,
  type CustomerInput,
  type CustomerRow,
} from "@/lib/actions/customers";
import { listCustomersForBase, type CustomerBaseRow } from "@/lib/actions/messages";
import type { CustomerConsentSummary } from "@/lib/actions/consent";
import { SmsConsentFields } from "@/components/sms-consent-fields";
import { ConversationPanel } from "./conversation-panel";
import { BulkPanel } from "./bulk-panel";
import { CustomerDetailsModal } from "./customer-details-modal";

type Filter = "all" | "needs_reply" | "can_text";

function initialsOf(name: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "");
}

function formatDate(iso: string | null): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  }
  const diffDays = Math.round((now.getTime() - date.getTime()) / 86400000);
  if (diffDays < 7) return date.toLocaleDateString("en-AU", { weekday: "short" });
  return date.toLocaleDateString("en-AU", { month: "short", day: "numeric" });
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
  initialCustomers: CustomerBaseRow[];
  canManage: boolean;
  businessName: string;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [isPending, startTransition] = useTransition();
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"list" | "thread">("list");

  const [detailsFor, setDetailsFor] = useState<CustomerRow | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<CustomerInput>(emptyInput());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formConsent, setFormConsent] = useState<CustomerConsentSummary | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialogOpen && !dialog.open) dialog.showModal();
    else if (!dialogOpen && dialog.open) dialog.close();
  }, [dialogOpen]);

  function refresh() {
    startTransition(async () => {
      const result = await listCustomersForBase(search);
      if ("error" in result) {
        setLoadError(result.error);
        return;
      }
      setLoadError(null);
      setCustomers(result);
    });
  }

  useEffect(() => {
    const handle = setTimeout(refresh, 250);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function openAdd() {
    setForm(emptyInput());
    setFormError(null);
    setFormConsent(null);
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const result = await createCustomer(form);
    setSaving(false);
    if (result && "error" in result) {
      setFormError(result.error);
      return;
    }
    setDialogOpen(false);
    refresh();
  }

  function selectRow(id: string) {
    setSelectedIds(new Set());
    setActiveId(id);
    setMobileView("thread");
  }

  function toggleCheckbox(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
    if (next.size === 1) {
      setActiveId([...next][0]);
      setMobileView("thread");
    } else if (next.size === 0) {
      setActiveId(null);
    } else {
      setActiveId(null);
      setMobileView("thread");
    }
  }

  async function openDetailsFor(id: string) {
    const full = await listCustomers();
    if (!("error" in full)) {
      const match = full.find((c) => c.id === id);
      if (match) setDetailsFor(match);
    }
  }

  async function handleRemove(id: string) {
    const result = await deleteCustomer(id);
    if (result && "error" in result) {
      setLoadError(result.error);
      return;
    }
    if (activeId === id) setActiveId(null);
    setDetailsFor(null);
    refresh();
  }

  const needle = search.trim().toLowerCase();
  const filtered = customers.filter((c) => {
    if (filter === "needs_reply" && !c.needsReply) return false;
    if (filter === "can_text" && !c.canText) return false;
    if (!needle) return true;
    return [c.name, c.phone, c.email].filter(Boolean).join(" ").toLowerCase().includes(needle);
  });

  const activeCustomer = customers.find((c) => c.id === activeId) ?? null;
  const selectedCustomers = customers.filter((c) => selectedIds.has(c.id));
  const needsReplyCount = customers.filter((c) => c.needsReply).length;

  return (
    <>
      <div className="row" style={{ marginBottom: 14, justifyContent: "flex-end" }}>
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

      <section className="card cust-inbox" data-mobile-view={mobileView}>
        <div className="cust-list">
          <div className="cust-list-head">
            <div className="search">
              <input
                type="search"
                aria-label="Search customers"
                placeholder="Search by name, number or email"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="tabs" role="group">
              <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
                All
              </button>
              <button type="button" aria-pressed={filter === "needs_reply"} onClick={() => setFilter("needs_reply")}>
                Needs a reply{needsReplyCount > 0 ? ` (${needsReplyCount})` : ""}
              </button>
              <button type="button" aria-pressed={filter === "can_text"} onClick={() => setFilter("can_text")}>
                Can text
              </button>
            </div>
          </div>
          <div className="cust-items">
            {filtered.length === 0 ? (
              <p className="empty" style={{ padding: 16 }}>
                {isPending
                  ? "Searching…"
                  : search || filter !== "all"
                    ? "No customers match."
                    : "No customers yet. Add one, or they'll show up here the first time Ringly takes a call, text or email."}
              </p>
            ) : (
              filtered.map((c) => (
                <div
                  key={c.id}
                  className={`cust-item${activeId === c.id ? " active" : ""}`}
                  onClick={() => selectRow(c.id)}
                  role="button"
                  tabIndex={0}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.has(c.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleCheckbox(c.id)}
                    aria-label={`Select ${c.name ?? "customer"}`}
                  />
                  <span className="avatar" aria-hidden="true">
                    {initialsOf(c.name)}
                  </span>
                  <div className="who">
                    <b>{c.name || "Unnamed"}</b>
                    <span>{c.lastMessagePreview ?? "No messages yet"}</span>
                    {c.needsReply && <span className="chip bad">Needs a reply</span>}
                  </div>
                  <div className="meta">
                    <time>{formatDate(c.lastMessageAt)}</time>
                    <div className="quick">
                      <button
                        type="button"
                        disabled={!c.phone}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectRow(c.id);
                        }}
                      >
                        Text
                      </button>
                      <button
                        type="button"
                        disabled={!c.email}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectRow(c.id);
                        }}
                      >
                        Email
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {selectedCustomers.length >= 2 ? (
          <BulkPanel
            customers={selectedCustomers}
            onClear={() => {
              setSelectedIds(new Set());
              setMobileView("list");
            }}
            onChanged={refresh}
          />
        ) : activeCustomer ? (
          <ConversationPanel
            key={activeCustomer.id}
            customer={activeCustomer}
            onOpenDetails={() => openDetailsFor(activeCustomer.id)}
            onBack={() => setMobileView("list")}
            onChanged={refresh}
          />
        ) : (
          <div className="cust-thread">
            <div className="cust-thread-empty">Pick a customer to text or email them.</div>
          </div>
        )}
      </section>

      {detailsFor && (
        <CustomerDetailsModal
          key={detailsFor.id}
          customer={detailsFor}
          canManage={canManage}
          onClose={() => setDetailsFor(null)}
          onRemove={() => handleRemove(detailsFor.id)}
        />
      )}

      <dialog ref={dialogRef} onClose={() => setDialogOpen(false)} aria-label="Add customer">
        <form onSubmit={handleSubmit}>
          <h2>Add customer</h2>
          <label className="field">
            <span>Name</span>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required autoFocus />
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
            <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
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
            <textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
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
                  formConsent ? { transactional: !!formConsent.transactional, marketing: !!formConsent.marketing } : undefined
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
              {saving ? "Saving…" : "Add customer"}
            </button>
          </div>
        </form>
      </dialog>

    </>
  );
}
