"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { hasAccess, type Permissions } from "@/lib/permissions";
import { hasActiveConsent, recordSmsConsent, buildConsentText } from "@/lib/sms-consent";
import { sendSms } from "@/lib/twilio";
import { smsStatusCallbackUrl } from "@/lib/automations";
import { sendCustomerEmailMessage } from "@/lib/email";

export type ActionState = { error: string } | { success: true } | undefined;

export type CustomerMessage = {
  id: string;
  channel: "sms" | "email";
  direction: "inbound" | "outbound";
  subject: string | null;
  body: string;
  status: "queued" | "sent" | "delivered" | "failed" | "received";
  error: string | null;
  createdAt: string;
};

function mapMessage(m: Record<string, unknown>): CustomerMessage {
  return {
    id: m.id as string,
    channel: m.channel as "sms" | "email",
    direction: m.direction as "inbound" | "outbound",
    subject: (m.subject as string | null) ?? null,
    body: m.body as string,
    status: m.status as CustomerMessage["status"],
    error: (m.error as string | null) ?? null,
    createdAt: m.created_at as string,
  };
}

function requireManage(membership: { permissions: Permissions } | null) {
  return !!membership && hasAccess(membership.permissions.customers_calls, "manage");
}

export type CustomerBaseRow = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  status: "lead" | "active" | "past";
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  lastMessageChannel: "sms" | "email" | null;
  needsReply: boolean;
  canText: boolean;
};

// Enriches the existing customer list (lib/actions/customers.ts) with the
// Customer Base texting UI's own derived fields — computed at read time
// from customer_messages and sms_consents rather than duplicated onto the
// customer record, same approach as listCustomers' own call/booking stats.
export async function listCustomersForBase(search?: string): Promise<CustomerBaseRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const { listCustomers } = await import("@/lib/actions/customers");
  const base = await listCustomers(search);
  if ("error" in base) return base;
  if (base.length === 0) return [];

  const supabase = await createClient();
  const ids = base.map((c) => c.id);

  const [{ data: optOutRows }, { data: msgRows }] = await Promise.all([
    supabase.from("customers").select("id, sms_opt_out").in("id", ids),
    supabase
      .from("customer_messages")
      .select("customer_id, channel, direction, body, created_at")
      .eq("business_id", membership.businessId)
      .in("customer_id", ids)
      .order("created_at", { ascending: false }),
  ]);

  const optOutById = new Map((optOutRows ?? []).map((r) => [r.id, r.sms_opt_out as boolean]));
  const lastByCustomer = new Map<string, { channel: string; direction: string; body: string; created_at: string }>();
  for (const m of msgRows ?? []) {
    if (!lastByCustomer.has(m.customer_id)) lastByCustomer.set(m.customer_id, m);
  }

  const phones = base.map((c) => c.phone).filter((p): p is string => !!p);
  const { data: consentRows } = phones.length
    ? await supabase
        .from("sms_consents")
        .select("phone")
        .eq("business_id", membership.businessId)
        .eq("consent_type", "transactional")
        .eq("status", "granted")
        .is("revoked_at", null)
        .in("phone", phones)
    : { data: [] };
  const consentedPhones = new Set((consentRows ?? []).map((r) => r.phone as string));

  return base.map((c): CustomerBaseRow => {
    const last = lastByCustomer.get(c.id);
    const optedOut = optOutById.get(c.id) ?? false;
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      status: c.status,
      lastMessagePreview: last?.body.slice(0, 140) ?? null,
      lastMessageAt: last?.created_at ?? null,
      lastMessageChannel: (last?.channel as "sms" | "email" | undefined) ?? null,
      needsReply: last?.direction === "inbound",
      canText: !!c.phone && !optedOut && consentedPhones.has(c.phone),
    };
  });
}

export async function listCustomerMessages(customerId: string): Promise<CustomerMessage[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_messages")
    .select("id, channel, direction, subject, body, status, error, created_at")
    .eq("business_id", membership.businessId)
    .eq("customer_id", customerId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[listCustomerMessages] query failed:", error);
    return { error: "Couldn't load this conversation." };
  }
  return (data ?? []).map(mapMessage);
}

export type SendTextResult = { success: true } | { error: string; code?: "no_consent" | "no_phone" };

export async function sendCustomerText(customerId: string, body: string): Promise<SendTextResult> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (!requireManage(membership)) return { error: "You don't have permission to text customers." };

  const text = body.trim();
  if (!text) return { error: "Write a message first." };

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from("customers")
    .select("phone, sms_opt_out")
    .eq("id", customerId)
    .eq("business_id", membership.businessId)
    .maybeSingle();

  if (!customer?.phone) return { error: "This customer has no phone number on file.", code: "no_phone" };
  if (customer.sms_opt_out) return { error: "This customer has texted STOP and can't be messaged.", code: "no_consent" };

  const consented = await hasActiveConsent(supabase, {
    businessId: membership.businessId,
    phone: customer.phone,
    consentType: "transactional",
  });
  if (!consented) {
    return { error: "This customer hasn't agreed to receive texts yet.", code: "no_consent" };
  }

  const { data: phoneConnection } = await supabase
    .from("phone_connections")
    .select("phone_number")
    .eq("business_id", membership.businessId)
    .maybeSingle();
  if (!phoneConnection?.phone_number) {
    return { error: "Connect a phone number before texting customers." };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("customer_messages")
    .insert({
      business_id: membership.businessId,
      customer_id: customerId,
      channel: "sms",
      direction: "outbound",
      body: text,
      status: "queued",
      sent_by: membership.userId,
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    console.error("[sendCustomerText] insert failed:", insertError);
    return { error: "Couldn't send this text. Please try again." };
  }

  try {
    const sent = await sendSms({
      from: phoneConnection.phone_number,
      to: customer.phone,
      body: text,
      statusCallback: smsStatusCallbackUrl(),
    });
    await supabase
      .from("customer_messages")
      .update({ status: "sent", provider_message_id: sent.sid })
      .eq("id", inserted.id);
  } catch (err) {
    console.error("[sendCustomerText] Twilio send failed:", err);
    await supabase
      .from("customer_messages")
      .update({ status: "failed", error: String(err) })
      .eq("id", inserted.id);
    return { error: "This text didn't go through. You can try sending it again." };
  }

  revalidatePath("/customers");
  return { success: true };
}

export async function sendCustomerEmail(
  customerId: string,
  subject: string,
  body: string,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (!requireManage(membership)) return { error: "You don't have permission to email customers." };

  const text = body.trim();
  const subj = subject.trim();
  if (!text) return { error: "Write a message first." };
  if (!subj) return { error: "Add a subject." };

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from("customers")
    .select("email")
    .eq("id", customerId)
    .eq("business_id", membership.businessId)
    .maybeSingle();
  if (!customer?.email) return { error: "This customer has no email address on file." };

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: inserted, error: insertError } = await supabase
    .from("customer_messages")
    .insert({
      business_id: membership.businessId,
      customer_id: customerId,
      channel: "email",
      direction: "outbound",
      subject: subj,
      body: text,
      status: "queued",
      sent_by: membership.userId,
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    console.error("[sendCustomerEmail] insert failed:", insertError);
    return { error: "Couldn't send this email. Please try again." };
  }

  const sent = await sendCustomerEmailMessage({
    to: customer.email,
    subject: subj,
    body: text,
    businessName: membership.businessName,
    replyTo: user?.email,
  });

  if ("error" in sent) {
    await supabase
      .from("customer_messages")
      .update({ status: "failed", error: sent.error })
      .eq("id", inserted.id);
    return sent;
  }

  await supabase.from("customer_messages").update({ status: "sent" }).eq("id", inserted.id);
  revalidatePath("/customers");
  return { success: true };
}

export type BulkRecipientResult = {
  customerId: string;
  name: string;
  status: "sent" | "failed" | "skipped_no_consent" | "skipped_no_contact";
  error?: string;
};

function personalize(template: string, firstName: string): string {
  return template.replace(/\[first name\]/gi, firstName || "there");
}

// Sends one message per selected customer — never a single multi-recipient
// call — so each person's body is personalized and their delivery outcome
// is tracked independently, and so one failure or one missing consent never
// blocks or is reported against anyone else.
export async function sendBulkMessages(
  customerIds: string[],
  channel: "sms" | "email",
  body: string,
  subject?: string,
): Promise<BulkRecipientResult[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (!requireManage(membership)) return { error: "You don't have permission to message customers." };
  if (!body.trim()) return { error: "Write a message first." };
  if (channel === "email" && !subject?.trim()) return { error: "Add a subject." };
  if (customerIds.length === 0) return { error: "Select at least one customer." };

  const results: BulkRecipientResult[] = [];
  // Sequential, not Promise.all — keeps each send's own consent check and
  // Twilio/Resend call isolated, so a slow or failed recipient can't affect
  // another's result, and the per-recipient array stays in selection order.
  for (const customerId of customerIds) {
    const supabase = await createClient();
    const { data: customer } = await supabase
      .from("customers")
      .select("name, phone, email, sms_opt_out")
      .eq("id", customerId)
      .eq("business_id", membership.businessId)
      .maybeSingle();

    const name = customer?.name || "Customer";

    if (channel === "sms") {
      if (!customer?.phone) {
        results.push({ customerId, name, status: "skipped_no_contact" });
        continue;
      }
      if (customer.sms_opt_out) {
        results.push({ customerId, name, status: "skipped_no_consent" });
        continue;
      }
      const consented = await hasActiveConsent(supabase, {
        businessId: membership.businessId,
        phone: customer.phone,
        consentType: "transactional",
      });
      if (!consented) {
        results.push({ customerId, name, status: "skipped_no_consent" });
        continue;
      }
      const personalBody = personalize(body, name.split(" ")[0] ?? "");
      const sendResult = await sendCustomerText(customerId, personalBody);
      results.push(
        "error" in sendResult
          ? { customerId, name, status: "failed", error: sendResult.error }
          : { customerId, name, status: "sent" },
      );
    } else {
      if (!customer?.email) {
        results.push({ customerId, name, status: "skipped_no_contact" });
        continue;
      }
      const personalBody = personalize(body, name.split(" ")[0] ?? "");
      const sendResult = await sendCustomerEmail(customerId, subject ?? "", personalBody);
      results.push(
        sendResult && "error" in sendResult
          ? { customerId, name, status: "failed", error: sendResult.error }
          : { customerId, name, status: "sent" },
      );
    }
  }

  revalidatePath("/customers");
  return results;
}

// The "They've said yes" quick action in the texting panel — lets staff
// record that a customer verbally agreed to texts, going through the same
// recordSmsConsent/buildConsentText path (and same audit trail) as the
// Add/Edit customer form's consent checkboxes, never a silent bypass.
export async function recordCustomerVerbalConsent(customerId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (!requireManage(membership)) return { error: "You don't have permission to do this." };

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from("customers")
    .select("phone")
    .eq("id", customerId)
    .eq("business_id", membership.businessId)
    .maybeSingle();
  if (!customer?.phone) return { error: "This customer has no phone number on file." };

  const result = await recordSmsConsent(supabase, {
    businessId: membership.businessId,
    customerId,
    phone: customer.phone,
    consentType: "transactional",
    consentText: buildConsentText(membership.businessName, "transactional"),
    source: "staff_customer_form",
  });
  if ("error" in result) return { error: "Couldn't save this consent. Please try again." };

  revalidatePath("/customers");
  return { success: true };
}
