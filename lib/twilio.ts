import "server-only";
import crypto from "node:crypto";

const BASE_URL = "https://api.twilio.com/2010-04-01";

function accountSid(): string {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  if (!sid) throw new Error("TWILIO_ACCOUNT_SID is not set");
  return sid;
}

function apiKeySid(): string {
  const sid = process.env.TWILIO_API_KEY_SID;
  if (!sid) throw new Error("TWILIO_API_KEY_SID is not set");
  return sid;
}

function apiKeySecret(): string {
  const secret = process.env.TWILIO_API_KEY_SECRET;
  if (!secret) throw new Error("TWILIO_API_KEY_SECRET is not set");
  return secret;
}

function authToken(): string {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) throw new Error("TWILIO_AUTH_TOKEN is not set");
  return token;
}

function basicAuthHeader(): string {
  // Day-to-day API calls use the restricted API Key, not the all-powerful
  // Auth Token — the Auth Token is reserved for webhook signature
  // verification below, where Twilio requires it specifically.
  return "Basic " + Buffer.from(`${apiKeySid()}:${apiKeySecret()}`).toString("base64");
}

async function twilioFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}/Accounts/${accountSid()}${path}`, {
    ...init,
    headers: {
      Authorization: basicAuthHeader(),
      ...init?.headers,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Twilio ${init?.method ?? "GET"} ${path} failed: ${res.status} ${body}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export type AvailableNumber = {
  phoneNumber: string;
  friendlyName: string;
  locality: string | null;
  region: string | null;
  isoCountry: string;
  capabilities: { voice: boolean; sms: boolean; mms: boolean };
};

// Read-only — no cost, no account mutation. Safe to call freely to populate
// a "choose a number" UI before any purchase decision is made.
export async function searchAvailableUsNumbers(opts: {
  areaCode?: string;
  region?: string;
}): Promise<AvailableNumber[]> {
  const params = new URLSearchParams({ VoiceEnabled: "true", SmsEnabled: "true" });
  if (opts.areaCode) params.set("AreaCode", opts.areaCode);
  if (opts.region) params.set("InRegion", opts.region);
  const res = await twilioFetch<{
    available_phone_numbers: Array<{
      phone_number: string;
      friendly_name: string;
      locality: string | null;
      region: string | null;
      iso_country: string;
      capabilities: { voice: boolean; SMS: boolean; MMS: boolean };
    }>;
  }>(`/AvailablePhoneNumbers/US/Local.json?${params.toString()}`);

  return res.available_phone_numbers.map((n) => ({
    phoneNumber: n.phone_number,
    friendlyName: n.friendly_name,
    locality: n.locality,
    region: n.region,
    isoCountry: n.iso_country,
    capabilities: {
      voice: n.capabilities.voice,
      sms: n.capabilities.SMS,
      mms: n.capabilities.MMS,
    },
  }));
}

export type UsNumberPricing = {
  monthlyRental: number;
  perMinuteInbound: number;
  currency: string;
};

// Twilio's own live pricing (free, read-only) for a US local number — real
// numbers so a purchase-confirmation screen can show the actual monthly
// rental and per-minute inbound rate instead of a guessed figure.
export async function getUsLocalNumberPricing(): Promise<UsNumberPricing> {
  const [numbers, voice] = await Promise.all([
    fetch("https://pricing.twilio.com/v1/PhoneNumbers/Countries/US", {
      headers: { Authorization: basicAuthHeader() },
      cache: "no-store",
    }).then((r) => r.json()),
    fetch("https://pricing.twilio.com/v1/Voice/Countries/US", {
      headers: { Authorization: basicAuthHeader() },
      cache: "no-store",
    }).then((r) => r.json()),
  ]);
  const local = numbers.phone_number_prices?.find((p: { number_type: string }) => p.number_type === "local");
  const inbound = voice.inbound_call_prices?.find((p: { number_type: string }) => p.number_type === "local");
  return {
    monthlyRental: Number(local?.current_price ?? 1.15),
    perMinuteInbound: Number(inbound?.current_price ?? 0.0085),
    currency: numbers.price_unit ?? "USD",
  };
}

export type PurchasedNumber = {
  sid: string;
  phoneNumber: string;
  friendlyName: string;
};

// Spends real money and is blocked outright on a Trial account's own numbers
// page in most cases — never called from this codebase without a deliberate,
// separate decision to upgrade Twilio and purchase. Implemented now so the
// rest of the pipeline (DB write, Retell binding) has a real function to
// call once that decision is made, not a TODO.
export async function purchasePhoneNumber(
  phoneNumber: string,
  opts: { voiceWebhookUrl: string; statusCallbackUrl: string },
): Promise<PurchasedNumber> {
  const body = new URLSearchParams({
    PhoneNumber: phoneNumber,
    VoiceUrl: opts.voiceWebhookUrl,
    VoiceMethod: "POST",
    StatusCallback: opts.statusCallbackUrl,
    StatusCallbackMethod: "POST",
  });
  const res = await twilioFetch<{
    sid: string;
    phone_number: string;
    friendly_name: string;
  }>(`/IncomingPhoneNumbers.json`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  return { sid: res.sid, phoneNumber: res.phone_number, friendlyName: res.friendly_name };
}

// No cost — repoints an already-owned number's inbound-call webhook. Useful
// once a number exists, e.g. if the webhook URL changes between deploys.
export async function updateNumberVoiceWebhook(
  phoneNumberSid: string,
  opts: { voiceWebhookUrl: string; statusCallbackUrl: string },
): Promise<void> {
  const body = new URLSearchParams({
    VoiceUrl: opts.voiceWebhookUrl,
    VoiceMethod: "POST",
    StatusCallback: opts.statusCallbackUrl,
    StatusCallbackMethod: "POST",
  });
  await twilioFetch(`/IncomingPhoneNumbers/${phoneNumberSid}.json`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
}

// Releases an owned number back to Twilio's pool — stops future monthly
// charges for it immediately. No cost to call; the number itself is gone
// afterward (Twilio doesn't hold it for you), so this is destructive even
// though it's free, same category as deleting a Retell agent.
export async function releasePhoneNumber(phoneNumberSid: string): Promise<void> {
  await twilioFetch(`/IncomingPhoneNumbers/${phoneNumberSid}.json`, { method: "DELETE" });
}

export type TwilioCallStatus = {
  sid: string;
  status: string;
  from: string;
  to: string;
  startTime: string | null;
  endTime: string | null;
  duration: string | null;
};

// Read-only — safe at any time, including on Trial, for a call that already
// happened (e.g. reconciling a webhook-missed status update).
export async function getCallStatus(callSid: string): Promise<TwilioCallStatus> {
  const res = await twilioFetch<{
    sid: string;
    status: string;
    from: string;
    to: string;
    start_time: string | null;
    end_time: string | null;
    duration: string | null;
  }>(`/Calls/${callSid}.json`);
  return {
    sid: res.sid,
    status: res.status,
    from: res.from,
    to: res.to,
    startTime: res.start_time,
    endTime: res.end_time,
    duration: res.duration,
  };
}

export type SentSms = { sid: string; status: string };

// Sends one SMS from a business's connected number. Real money per segment
// on a real "from" number — on Twilio Trial, `to` must be a verified number
// (or one of Twilio's "magic" test numbers, which never actually send or
// charge: https://www.twilio.com/docs/iam/test-credentials). Every call site
// in this codebase must go through automation_runs dedupe before calling
// this — this function itself does not check for duplicates.
export async function sendSms(opts: {
  from: string;
  to: string;
  body: string;
  statusCallback?: string;
}): Promise<SentSms> {
  const body = new URLSearchParams({ From: opts.from, To: opts.to, Body: opts.body });
  if (opts.statusCallback) body.set("StatusCallback", opts.statusCallback);
  const res = await twilioFetch<{ sid: string; status: string }>(`/Messages.json`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  return { sid: res.sid, status: res.status };
}

// Twilio signs every webhook request with HMAC-SHA1, keyed with the Auth
// Token (not the API key — Twilio requires the Auth Token specifically for
// this), over the full request URL with sorted POST-param key+value pairs
// appended. This is what actually protects every webhook route below from a
// forged "a call happened" POST — never trust a Twilio webhook body without
// this passing first.
// https://www.twilio.com/docs/usage/webhooks/webhooks-security
export function isValidTwilioSignature(
  signatureHeader: string | null,
  fullUrl: string,
  params: Record<string, string>,
): boolean {
  if (!signatureHeader) return false;
  const sortedKeys = Object.keys(params).sort();
  let data = fullUrl;
  for (const key of sortedKeys) {
    data += key + params[key];
  }
  const expected = crypto.createHmac("sha1", authToken()).update(data, "utf8").digest("base64");
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(signatureHeader);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
