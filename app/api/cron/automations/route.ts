import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendSms } from "@/lib/twilio";
import { sendAlertEmail } from "@/lib/email";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { formatInstantInTimeZone } from "@/lib/timezone";
import {
  isAutomationAllowedForPlan,
  getAutomation,
  logAutomationRun,
  updateAutomationRun,
  renderTemplate,
  smsStatusCallbackUrl,
  type AutomationType,
} from "@/lib/automations";
import { hasActiveConsent } from "@/lib/sms-consent";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = SupabaseClient<any>;

async function enabledBusinessesFor(supabase: DB, type: AutomationType) {
  const { data } = await supabase
    .from("automations")
    .select("business_id")
    .eq("automation_type", type)
    .eq("enabled", true);
  const results: string[] = [];
  for (const row of data ?? []) {
    const planId = await getBusinessPlanId(supabase, row.business_id);
    if (isAutomationAllowedForPlan(planId, type)) results.push(row.business_id);
  }
  return results;
}

async function connectedNumberFor(supabase: DB, businessId: string): Promise<string | null> {
  const { data } = await supabase
    .from("phone_connections")
    .select("phone_number")
    .eq("business_id", businessId)
    .eq("status", "connected")
    .maybeSingle();
  return data?.phone_number ?? null;
}

async function customerOptedOut(supabase: DB, customerId: string | null): Promise<boolean> {
  if (!customerId) return false;
  const { data } = await supabase.from("customers").select("sms_opt_out").eq("id", customerId).maybeSingle();
  return data?.sms_opt_out ?? false;
}

// --- A: SMS follow-up — sends whatever was scheduled by the Retell webhook
// once its configured delay has elapsed. ---------------------------------
async function runSmsFollowUps(supabase: DB) {
  const { data: due } = await supabase
    .from("automation_runs")
    .select("id, business_id, customer_id, trigger_ref")
    .eq("automation_type", "sms_follow_up")
    .eq("status", "scheduled")
    .lte("scheduled_for", new Date().toISOString());

  for (const run of due ?? []) {
    const planId = await getBusinessPlanId(supabase, run.business_id);
    if (!isAutomationAllowedForPlan(planId, "sms_follow_up")) {
      await updateAutomationRun(supabase, run.id, { status: "skipped", outcome: "plan_disallows" });
      continue;
    }
    const automation = await getAutomation(supabase, run.business_id, "sms_follow_up");
    if (!automation.enabled) {
      await updateAutomationRun(supabase, run.id, { status: "skipped", outcome: "disabled" });
      continue;
    }
    if (await customerOptedOut(supabase, run.customer_id)) {
      await updateAutomationRun(supabase, run.id, { status: "skipped", outcome: "opted_out" });
      continue;
    }
    const { data: call } = await supabase.from("calls").select("from_number").eq("id", run.trigger_ref).maybeSingle();
    const from = await connectedNumberFor(supabase, run.business_id);
    if (!call?.from_number || !from) {
      await updateAutomationRun(supabase, run.id, { status: "failed", error: "no_phone_number" });
      continue;
    }
    if (!(await hasActiveConsent(supabase, { businessId: run.business_id, phone: call.from_number, consentType: "transactional" }))) {
      await updateAutomationRun(supabase, run.id, { status: "skipped", outcome: "no_consent" });
      continue;
    }
    const { data: business } = await supabase.from("businesses").select("name").eq("id", run.business_id).maybeSingle();
    const message = renderTemplate(automation.config.template, { business_name: business?.name ?? "us" });
    try {
      const sent = await sendSms({ from, to: call.from_number, body: message, statusCallback: smsStatusCallbackUrl() });
      await updateAutomationRun(supabase, run.id, { status: "sent", outcome: `sid:${sent.sid}` });
    } catch (err) {
      console.error("[cron/automations] sms_follow_up send failed:", err);
      await updateAutomationRun(supabase, run.id, { status: "failed", error: String(err) });
    }
  }
}

// --- B: job reminders — scans upcoming appointments for each configured
// interval and sends one reminder per (appointment, interval). -----------
async function runJobReminders(supabase: DB) {
  const businessIds = await enabledBusinessesFor(supabase, "job_reminders");
  const now = Date.now();

  for (const businessId of businessIds) {
    const automation = await getAutomation(supabase, businessId, "job_reminders");
    const { data: business } = await supabase.from("businesses").select("name, timezone").eq("id", businessId).maybeSingle();

    for (const intervalMinutes of automation.config.intervalsMinutes) {
      const windowStart = new Date(now).toISOString();
      const windowEnd = new Date(now + intervalMinutes * 60_000).toISOString();
      const { data: appointments } = await supabase
        .from("appointments")
        .select("id, customer_id, customer_phone, starts_at")
        .eq("business_id", businessId)
        .eq("status", "confirmed")
        .gt("starts_at", windowStart)
        .lte("starts_at", windowEnd);

      for (const appt of appointments ?? []) {
        if (!appt.customer_phone) continue;
        const reserved = await logAutomationRun(supabase, {
          businessId,
          type: "job_reminders",
          triggerRef: appt.id,
          runKey: String(intervalMinutes),
          customerId: appt.customer_id,
          status: "scheduled",
        });
        if (reserved.duplicate) continue;

        if (await customerOptedOut(supabase, appt.customer_id)) {
          await updateAutomationRun(supabase, reserved.id, { status: "skipped", outcome: "opted_out" });
          continue;
        }
        if (!(await hasActiveConsent(supabase, { businessId, phone: appt.customer_phone, consentType: "transactional" }))) {
          await updateAutomationRun(supabase, reserved.id, { status: "skipped", outcome: "no_consent" });
          continue;
        }
        const from = await connectedNumberFor(supabase, businessId);
        if (!from) {
          await updateAutomationRun(supabase, reserved.id, { status: "failed", error: "no_phone_number" });
          continue;
        }
        const { date, time } = formatInstantInTimeZone(new Date(appt.starts_at), business?.timezone ?? "UTC");
        const message = renderTemplate(automation.config.template, {
          business_name: business?.name ?? "us",
          appointment_date: date,
          appointment_time: time,
        });
        try {
          const sent = await sendSms({
            from,
            to: appt.customer_phone,
            body: message,
            statusCallback: smsStatusCallbackUrl(),
          });
          await updateAutomationRun(supabase, reserved.id, { status: "awaiting_reply", outcome: `sid:${sent.sid}` });
        } catch (err) {
          console.error("[cron/automations] job_reminders send failed:", err);
          await updateAutomationRun(supabase, reserved.id, { status: "failed", error: String(err) });
        }
      }
    }
  }
}

// --- C: post-service follow-up — scans jobs genuinely marked complete. --
async function runPostServiceFollowUps(supabase: DB) {
  const businessIds = await enabledBusinessesFor(supabase, "post_service_follow_up");
  const now = Date.now();

  for (const businessId of businessIds) {
    const automation = await getAutomation(supabase, businessId, "post_service_follow_up");
    const { data: business } = await supabase.from("businesses").select("name").eq("id", businessId).maybeSingle();
    const cutoff = new Date(now - automation.config.delayMinutes * 60_000).toISOString();
    // A floor on how far back this looks, independent of delayMinutes — the
    // dedupe index stops a double-send, but with no floor at all, turning
    // this automation on would immediately queue a "how was your job"
    // message for every job ever completed, however long ago. 48 hours
    // comfortably covers a cron outage or the automation being enabled a
    // little late, without resurrecting months-old history.
    const windowStart = new Date(now - 48 * 60 * 60_000).toISOString();

    const { data: appointments } = await supabase
      .from("appointments")
      .select("id, customer_id, customer_phone")
      .eq("business_id", businessId)
      .eq("status", "completed")
      .lte("completed_at", cutoff)
      .gte("completed_at", windowStart);

    for (const appt of appointments ?? []) {
      if (!appt.customer_phone) continue;
      const reserved = await logAutomationRun(supabase, {
        businessId,
        type: "post_service_follow_up",
        triggerRef: appt.id,
        customerId: appt.customer_id,
        status: "scheduled",
      });
      if (reserved.duplicate) continue;

      if (await customerOptedOut(supabase, appt.customer_id)) {
        await updateAutomationRun(supabase, reserved.id, { status: "skipped", outcome: "opted_out" });
        continue;
      }
      if (!(await hasActiveConsent(supabase, { businessId, phone: appt.customer_phone, consentType: "transactional" }))) {
        await updateAutomationRun(supabase, reserved.id, { status: "skipped", outcome: "no_consent" });
        continue;
      }
      const from = await connectedNumberFor(supabase, businessId);
      if (!from) {
        await updateAutomationRun(supabase, reserved.id, { status: "failed", error: "no_phone_number" });
        continue;
      }
      const message = renderTemplate(automation.config.satisfactionTemplate, { business_name: business?.name ?? "us" });
      try {
        const sent = await sendSms({
          from,
          to: appt.customer_phone,
          body: message,
          statusCallback: smsStatusCallbackUrl(),
        });
        await updateAutomationRun(supabase, reserved.id, { status: "awaiting_reply", outcome: `sid:${sent.sid}` });
      } catch (err) {
        console.error("[cron/automations] post_service_follow_up send failed:", err);
        await updateAutomationRun(supabase, reserved.id, { status: "failed", error: String(err) });
      }
    }
  }
}

// --- D: urgent escalation — notifies the alternative contact for any
// unresolved alert past its configured timeout. --------------------------
async function runUrgentEscalations(supabase: DB) {
  const businessIds = await enabledBusinessesFor(supabase, "urgent_escalation");

  for (const businessId of businessIds) {
    const automation = await getAutomation(supabase, businessId, "urgent_escalation");
    if (!automation.config.altContactPhone && !automation.config.altContactEmail) continue;
    const cutoff = new Date(Date.now() - automation.config.escalationMinutes * 60_000).toISOString();

    const { data: alerts } = await supabase
      .from("urgent_alerts")
      .select("id, customer_name, job_type, reason, customer_phone, address")
      .eq("business_id", businessId)
      .eq("status", "open")
      .lte("alerted_at", cutoff);

    for (const alert of alerts ?? []) {
      const reserved = await logAutomationRun(supabase, {
        businessId,
        type: "urgent_escalation",
        triggerRef: alert.id,
        runKey: "escalate",
        status: "scheduled",
      });
      if (reserved.duplicate) continue;

      const summary = [
        "Unresolved urgent job alert — no one acknowledged it in time.",
        alert.customer_name ? `Customer: ${alert.customer_name}` : null,
        alert.customer_phone ? `Phone: ${alert.customer_phone}` : null,
        alert.address ? `Address: ${alert.address}` : null,
        alert.job_type ? `Job: ${alert.job_type}` : null,
        alert.reason ? `Reason: ${alert.reason}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      let ok = true;
      const errors: string[] = [];
      if (automation.config.altContactPhone) {
        const from = await connectedNumberFor(supabase, businessId);
        if (from) {
          try {
            await sendSms({ from, to: automation.config.altContactPhone, body: summary });
          } catch (err) {
            console.error("[cron/automations] urgent escalation sms failed:", err);
            ok = false;
            errors.push(`sms: ${String(err)}`);
          }
        } else {
          ok = false;
          errors.push("sms: no_phone_number");
        }
      }
      if (automation.config.altContactEmail) {
        const result = await sendAlertEmail({
          to: automation.config.altContactEmail,
          subject: "Unresolved urgent job alert",
          body: summary,
        });
        if ("error" in result) {
          ok = false;
          errors.push(`email: ${result.error}`);
        }
      }

      await supabase
        .from("urgent_alerts")
        .update({ status: "escalated", escalated_at: new Date().toISOString() })
        .eq("id", alert.id);
      await updateAutomationRun(supabase, reserved.id, {
        status: ok ? "sent" : "failed",
        error: errors.length ? errors.join("; ") : null,
      });
    }
  }
}

// Vercel Cron hits this every 5 minutes (see vercel.json), authenticated by
// the Authorization header Vercel automatically attaches when CRON_SECRET
// is set. This is the only place scheduled (non-urgent) automation work
// actually runs — urgent alerts themselves are sent inline from the Retell
// webhook; this sweep only handles their escalation timeout.
export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const supabase = createAdminClient();
  try {
    await runSmsFollowUps(supabase);
    await runJobReminders(supabase);
    await runPostServiceFollowUps(supabase);
    await runUrgentEscalations(supabase);
  } catch (err) {
    console.error("[cron/automations] sweep failed:", err);
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
