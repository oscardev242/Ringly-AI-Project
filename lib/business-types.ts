// Shared label map for the businesses.business_type enum (migration
// 0001_foundation.sql). Plain data, not a server action — importable from
// both server ("use server") and client files.
export const BUSINESS_TYPE_LABELS: Record<string, string> = {
  plumbing: "Plumbing",
  electrical: "Electrical",
  hvac: "HVAC",
  roofing: "Roofing",
  locksmith: "Locksmith",
  pest_control: "Pest control",
  other: "Other",
};
