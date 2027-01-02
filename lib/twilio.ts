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

// Twilio's number inventory is split into these pools per country. AU (and
// several other countries) have a separate "mobile" pool that the NANP-only
// US market has no equivalent of — a US "local" number covers what AU splits
// into "local" and "mobile".
export type NumberType = "local" | "mobile" | "tollfree";

// Default market this app provisions numbers for — used as the fallback
// country everywhere a call site doesn't pass one explicitly. Kept as one
// constant (not hardcoded at each call site) so a future market can be added
// by passing a different country, not by hunting down every "AU" literal.
export const DEFAULT_NUMBER_COUNTRY = "AU";

function twilioNumberSearchPath(numberType: NumberType): string {
  if (numberType === "tollfree") return "TollFree";
  if (numberType === "mobile") return "Mobile";
  return "Local";
}

// Read-only — no cost, no account mutation. Safe to call freely to populate
// a "choose a number" UI before any purchase decision is made. `country` is
// the ISO country code Twilio's inventory is searched in (e.g. "AU", "US").
// `areaCode` only has meaning for NANP countries (US/CA) — Twilio's AU
// inventory isn't organized by area code, so AU searches should use
// `contains` instead (confirmed live against Twilio's AU endpoints: AreaCode
// is simply ignored there, Contains/InRegion are the real filters).
export async function searchAvailablePhoneNumbers(opts: {
  country: string;
  areaCode?: string;
  contains?: string;
  region?: string;
  numberType?: NumberType;
}): Promise<AvailableNumber[]> {
  const params = new URLSearchParams({ VoiceEnabled: "true", SmsEnabled: "true" });
  const numberType = opts.numberType ?? "local";
  // Toll-free numbers aren't organized by area code — Twilio's TollFree
  // search endpoint doesn't accept that param, only Local does.
  if (opts.areaCode && numberType === "local") params.set("AreaCode", opts.areaCode);
  if (opts.contains) params.set("Contains", opts.contains);
  if (opts.region) params.set("InRegion", opts.region);
  const path = twilioNumberSearchPath(numberType);
  const res = await twilioFetch<{
    available_phone_numbers: Array<{
      phone_number: string;
      friendly_name: string;
      locality: string | null;
      region: string | null;
      iso_country: string;
      capabilities: { voice: boolean; SMS: boolean; MMS: boolean };
    }>;
  }>(`/AvailablePhoneNumbers/${opts.country}/${path}.json?${params.toString()}`);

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

export type NumberPricing = {
  monthlyRental: number;
  perMinuteInbound: number;
  currency: string;
};

// Twilio's own live pricing (free, read-only) for a number in the given
// country — real numbers so a purchase-confirmation screen can show the
// actual monthly rental and per-minute inbound rate instead of a guessed
// figure. Twilio quotes every country's number pricing in USD regardless of
// the number's own country (confirmed live for AU) — `currency` below
// reflects whatever Twilio's response actually says, not an assumption.
export async function getNumberPricing(
  country: string,
  numberType: NumberType = "local",
): Promise<NumberPricing> {
  const twilioPriceKey = numberType === "tollfree" ? "toll free" : numberType;
  const [numbers, voice] = await Promise.all([
    fetch(`https://pricing.twilio.com/v1/PhoneNumbers/Countries/${country}`, {
      headers: { Authorization: basicAuthHeader() },
      cache: "no-store",
    }).then((r) => r.json()),
    fetch(`https://pricing.twilio.com/v1/Voice/Countries/${country}`, {
      headers: { Authorization: basicAuthHeader() },
      cache: "no-store",
    }).then((r) => r.json()),
  ]);
  const priced = numbers.phone_number_prices?.find((p: { number_type: string }) => p.number_type === twilioPriceKey);
  const inbound = voice.inbound_call_prices?.find((p: { number_type: string }) => p.number_type === twilioPriceKey);
  if (!priced || !inbound) {
    throw new Error(`Twilio has no published ${numberType} pricing for ${country}`);
  }
  return {
    monthlyRental: Number(priced.current_price),
    perMinuteInbound: Number(inbound.current_price),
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
  opts: { voiceWebhookUrl: string; statusCallbackUrl: string; smsWebhookUrl: string },
): Promise<PurchasedNumber> {
  const body = new URLSearchParams({
    PhoneNumber: phoneNumber,
    VoiceUrl: opts.voiceWebhookUrl,
    VoiceMethod: "POST",
    StatusCallback: opts.statusCallbackUrl,
    StatusCallbackMethod: "POST",
    SmsUrl: opts.smsWebhookUrl,
    SmsMethod: "POST",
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
  opts: { voiceWebhookUrl: string; statusCallbackUrl: string; smsWebhookUrl: string },
): Promise<void> {
  const body = new URLSearchParams({
    VoiceUrl: opts.voiceWebhookUrl,
    VoiceMethod: "POST",
    StatusCallback: opts.statusCallbackUrl,
    StatusCallbackMethod: "POST",
    SmsUrl: opts.smsWebhookUrl,
    SmsMethod: "POST",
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

const MESSAGING_BASE_URL = "https://messaging.twilio.com/v1";

export type TollFreeVerificationSubmission = {
  tollFreePhoneNumberSid: string;
  businessName: string;
  businessStreetAddress: string;
  businessCity: string;
  businessStateRegion: string;
  businessPostalCode: string;
  businessCountry: string;
  website: string;
  useCaseSummary: string;
  contactFirstName: string;
  contactLastName: string;
  contactEmail: string;
  contactPhone: string;
  notificationEmail: string;
};

export type TollFreeVerificationStatus = "pending" | "approved" | "rejected" | "action_required";

export type TollFreeVerificationResult = {
  sid: string;
  status: TollFreeVerificationStatus;
  rejectionReason: string | null;
};

// Maps Twilio's own toll-free verification status strings to the smaller
// set this app displays/stores. Twilio's documented values are
// "pending-review", "in-review", "twilio-approved", "twilio-rejected" — an
// unrecognized value is treated as "action_required" rather than silently
// defaulting to "pending", so a real status we don't already know about
// surfaces for a human to look at rather than hiding behind "still waiting."
function mapTollFreeStatus(raw: string): TollFreeVerificationStatus {
  if (raw === "pending-review" || raw === "in-review") return "pending";
  if (raw === "twilio-approved") return "approved";
  if (raw === "twilio-rejected") return "rejected";
  return "action_required";
}

// Submits a business's genuine details for Twilio's toll-free SMS
// verification (https://www.twilio.com/docs/messaging/compliance/toll-free/api-submission)
// — this is the compliance step that unblocks SMS sending from an already-
// purchased toll-free number. Requires no Tax ID, unlike A2P 10DLC Brand
// registration. Real submission, not a draft — only call this once the
// business has confirmed its own details are accurate.
export async function submitTollFreeVerification(
  opts: TollFreeVerificationSubmission,
): Promise<TollFreeVerificationResult> {
  const body = new URLSearchParams({
    TollfreePhoneNumberSid: opts.tollFreePhoneNumberSid,
    BusinessName: opts.businessName,
    BusinessStreetAddress: opts.businessStreetAddress,
    BusinessCity: opts.businessCity,
    BusinessStateProvinceRegion: opts.businessStateRegion,
    BusinessPostalCode: opts.businessPostalCode,
    BusinessCountry: opts.businessCountry,
    BusinessWebsite: opts.website,
    UseCaseCategories: "CUSTOMER_CARE",
    UseCaseSummary: opts.useCaseSummary,
    ProductionMessageSample: opts.useCaseSummary,
    OptInImageUrls: opts.website,
    OptInType: "VERBAL",
    MessageVolume: "10",
    BusinessContactFirstName: opts.contactFirstName,
    BusinessContactLastName: opts.contactLastName,
    BusinessContactEmail: opts.contactEmail,
    BusinessContactPhone: opts.contactPhone,
    NotificationEmail: opts.notificationEmail,
  });
  const res = await fetch(`${MESSAGING_BASE_URL}/Tollfree/Verifications`, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    cache: "no-store",
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`Twilio POST Tollfree/Verifications failed: ${res.status} ${errBody}`);
  }
  const data = (await res.json()) as { sid: string; status: string; rejection_reason?: string | null };
  return {
    sid: data.sid,
    status: mapTollFreeStatus(data.status),
    rejectionReason: data.rejection_reason ?? null,
  };
}

// Read-only live status check — call this to refresh a verification that's
// still "pending" rather than trusting a cached status, since approval
// happens asynchronously on Twilio's side with no webhook this app relies on.
export async function getTollFreeVerificationStatus(verificationSid: string): Promise<TollFreeVerificationResult> {
  const res = await fetch(`${MESSAGING_BASE_URL}/Tollfree/Verifications/${verificationSid}`, {
    headers: { Authorization: basicAuthHeader() },
    cache: "no-store",
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`Twilio GET Tollfree/Verifications failed: ${res.status} ${errBody}`);
  }
  const data = (await res.json()) as { sid: string; status: string; rejection_reason?: string | null };
  return {
    sid: data.sid,
    status: mapTollFreeStatus(data.status),
    rejectionReason: data.rejection_reason ?? null,
  };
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
