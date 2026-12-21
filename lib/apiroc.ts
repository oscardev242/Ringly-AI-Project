import "server-only";

const BASE_URL = "https://api.apiroc.com/api";

function apiKey(): string {
  const key = process.env.APIROC_API_KEY;
  if (!key) throw new Error("APIROC_API_KEY is not set");
  return key;
}

function appId(): string {
  const id = process.env.APIROC_APP_ID;
  if (!id) throw new Error("APIROC_APP_ID is not set");
  return id;
}

async function apirocFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      "x-api-key": apiKey(),
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Apiroc ${init?.method ?? "GET"} ${path} failed: ${res.status} ${body}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export type ApirocProvider = "google" | "microsoft";

// Google/Microsoft only — Apple and CalDAV connect via connectBasicAuth below.
export function getOAuthAuthorizeUrl(
  provider: ApirocProvider,
  opts: { redirectUrl: string; state: string },
): string {
  const params = new URLSearchParams({
    redirectUrl: opts.redirectUrl,
    state: opts.state,
  });
  return `${BASE_URL}/v1/oauth/authorize/${appId()}/${provider}?${params.toString()}`;
}

export type EndUserAccount = {
  id: string;
  email: string;
  externalId: string;
  providerType: "GOOGLE" | "MICROSOFT" | "APPLE" | "CALDAV";
  status: "ACTIVE" | "EXPIRED";
  serverUrl: string | null;
};

export async function getEndUserAccount(endUserAccountId: string): Promise<EndUserAccount> {
  return apirocFetch<EndUserAccount>(`/v1/endUserAccounts/${endUserAccountId}`);
}

export async function deleteEndUserAccount(endUserAccountId: string): Promise<void> {
  await apirocFetch(`/v1/endUserAccounts/${endUserAccountId}`, { method: "DELETE" });
}

// Apple iCloud and CalDAV connect with credentials directly — no redirect.
export async function connectBasicAuth(
  provider: "apple" | "caldav",
  body: { email: string; password: string; serverUrl?: string; externalId?: string },
): Promise<EndUserAccount> {
  return apirocFetch<EndUserAccount>(`/v1/basicAuth/connect/${appId()}/${provider}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export type ApirocCalendar = {
  id: string;
  name: string;
  isPrimary: boolean;
  readOnly: boolean;
  timeZone: string;
};

export async function listCalendars(endUserAccountId: string): Promise<ApirocCalendar[]> {
  const res = await apirocFetch<{ data: ApirocCalendar[] }>(`/v1/calendars/${endUserAccountId}`);
  return res.data;
}

// The name of the account's primary calendar (falling back to the first
// one listed) — what we store as calendar_connections.calendar_name so the
// UI can show the calendar's own name, not just the provider and email.
// Returns null rather than throwing: callers treat a missing name as
// "connected, name unknown yet" rather than failing the whole connection.
export async function getPrimaryCalendarName(endUserAccountId: string): Promise<string | null> {
  try {
    const calendars = await listCalendars(endUserAccountId);
    const primary = calendars.find((c) => c.isPrimary) ?? calendars[0];
    return primary?.name ?? null;
  } catch (err) {
    console.error("[getPrimaryCalendarName] listCalendars failed:", err);
    return null;
  }
}

export async function listEvents(
  endUserAccountId: string,
  calendarId: string,
  opts: { startDateTime: string; endDateTime: string; timeZone: string },
): Promise<ApirocEvent[]> {
  const params = new URLSearchParams({
    startDateTime: opts.startDateTime,
    endDateTime: opts.endDateTime,
    timeZone: opts.timeZone,
  });
  const res = await apirocFetch<{ data: ApirocEvent[] }>(
    `/v1/events/${endUserAccountId}/${calendarId}?${params.toString()}`,
  );
  return res.data;
}

export type ApirocEventDateTime = { dateTime: string; timeZone: string };

export type ApirocEvent = {
  id: string;
  title: string;
  description?: string;
  start: ApirocEventDateTime;
  end: ApirocEventDateTime;
  isCancelled: boolean;
};

export type CreateEventInput = {
  title: string;
  description?: string;
  start: ApirocEventDateTime;
  end: ApirocEventDateTime;
};

export async function createEvent(
  endUserAccountId: string,
  calendarId: string,
  input: CreateEventInput,
): Promise<ApirocEvent> {
  return apirocFetch<ApirocEvent>(`/v1/events/${endUserAccountId}/${calendarId}`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateEvent(
  endUserAccountId: string,
  calendarId: string,
  eventId: string,
  input: Partial<CreateEventInput>,
): Promise<ApirocEvent> {
  return apirocFetch<ApirocEvent>(`/v1/events/${endUserAccountId}/${calendarId}/${eventId}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export async function deleteEvent(
  endUserAccountId: string,
  calendarId: string,
  eventId: string,
): Promise<void> {
  await apirocFetch(`/v1/events/${endUserAccountId}/${calendarId}/${eventId}`, {
    method: "DELETE",
  });
}

export type BusySlot = { start: ApirocEventDateTime; end: ApirocEventDateTime };

export async function getFreeBusy(
  endUserAccountId: string,
  input: { startDateTime: string; endDateTime: string; timeZone: string; calendarIds: string[] },
): Promise<{ calendarId: string; busySlots: BusySlot[] }[]> {
  return apirocFetch(`/v1/freeBusy/${endUserAccountId}`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
