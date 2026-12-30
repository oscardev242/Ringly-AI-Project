// Shared across server (actions, pages) and client (permission editor UI) —
// no server-only data access here, just the section/level/preset model.

export type Section =
  | "calendar"
  | "calendar_connections"
  | "phone_numbers"
  | "customers_calls"
  | "business_knowledge"
  | "automations"
  | "reports";

export type Level = "none" | "view" | "manage";

export type Permissions = Record<Section, Level>;

export const SECTIONS: { id: Section; label: string; detail: string }[] = [
  { id: "calendar", label: "Calendar", detail: "Adds, moves and cancels jobs, and blocks time" },
  { id: "calendar_connections", label: "Calendar connections", detail: "Sees which calendars are connected" },
  { id: "phone_numbers", label: "Phone numbers", detail: "Sees your numbers and if they're working" },
  { id: "customers_calls", label: "Customers and calls", detail: "Also edits customer details" },
  { id: "business_knowledge", label: "Business knowledge", detail: "Reads services, prices and answers" },
  { id: "automations", label: "Automations", detail: "Can't open automations" },
  { id: "reports", label: "Reports", detail: "Sees calls and bookings over time" },
];

export type Preset = "office" | "technician" | "view_only" | "custom";

export const PRESET_LABEL: Record<Preset, string> = {
  office: "Office",
  technician: "Technician",
  view_only: "View only",
  custom: "Custom access",
};

export const PRESET_DESCRIPTION: Record<Exclude<Preset, "custom">, string> = {
  office: "Runs the calendar and customers. Can see your calendar and number connections, but can't change them.",
  technician: "Sees jobs and customer details. Nothing else.",
  view_only: "Sees every section except billing, but can't change anything.",
};

const NONE: Permissions = {
  calendar: "none",
  calendar_connections: "none",
  phone_numbers: "none",
  customers_calls: "none",
  business_knowledge: "none",
  automations: "none",
  reports: "none",
};

export const PRESET_PERMISSIONS: Record<Exclude<Preset, "custom">, Permissions> = {
  office: {
    ...NONE,
    calendar: "manage",
    calendar_connections: "view",
    phone_numbers: "view",
    customers_calls: "manage",
    business_knowledge: "view",
    reports: "view",
  },
  technician: {
    ...NONE,
    calendar: "view",
    customers_calls: "view",
    business_knowledge: "view",
  },
  view_only: {
    ...NONE,
    calendar: "view",
    calendar_connections: "view",
    phone_numbers: "view",
    customers_calls: "view",
    business_knowledge: "view",
    automations: "view",
    reports: "view",
  },
};

export function presetForPermissions(perm: Permissions): Preset {
  for (const preset of ["office", "technician", "view_only"] as const) {
    const candidate = PRESET_PERMISSIONS[preset];
    if (SECTIONS.every((s) => candidate[s.id] === perm[s.id])) return preset;
  }
  return "custom";
}

export function normalizePermissions(raw: unknown): Permissions {
  const input = (raw ?? {}) as Partial<Record<Section, string>>;
  const out = { ...NONE };
  for (const s of SECTIONS) {
    const v = input[s.id];
    if (v === "view" || v === "manage") out[s.id] = v;
  }
  return out;
}

export function hasAccess(level: Level, min: Level): boolean {
  const rank: Record<Level, number> = { none: 0, view: 1, manage: 2 };
  return rank[level] >= rank[min];
}
