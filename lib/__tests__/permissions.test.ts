import { describe, expect, it } from "vitest";
import { hasAccess, normalizePermissions, presetForPermissions, PRESET_PERMISSIONS } from "@/lib/permissions";

describe("permissions", () => {
  describe("hasAccess", () => {
    it("ranks none < view < manage", () => {
      expect(hasAccess("none", "view")).toBe(false);
      expect(hasAccess("view", "view")).toBe(true);
      expect(hasAccess("view", "manage")).toBe(false);
      expect(hasAccess("manage", "view")).toBe(true);
      expect(hasAccess("manage", "manage")).toBe(true);
    });
  });

  describe("normalizePermissions", () => {
    it("defaults every section to none and only accepts view/manage", () => {
      const out = normalizePermissions({ calendar: "manage", reports: "bogus", phone_numbers: undefined });
      expect(out.calendar).toBe("manage");
      expect(out.reports).toBe("none");
      expect(out.phone_numbers).toBe("none");
      expect(out.automations).toBe("none");
    });

    it("handles null/undefined input without throwing", () => {
      expect(normalizePermissions(null).calendar).toBe("none");
      expect(normalizePermissions(undefined).calendar).toBe("none");
    });
  });

  describe("presetForPermissions", () => {
    it("recognizes each starting preset exactly", () => {
      expect(presetForPermissions(PRESET_PERMISSIONS.office)).toBe("office");
      expect(presetForPermissions(PRESET_PERMISSIONS.technician)).toBe("technician");
      expect(presetForPermissions(PRESET_PERMISSIONS.view_only)).toBe("view_only");
    });

    it("falls back to custom for any hand-edited combination", () => {
      const edited = { ...PRESET_PERMISSIONS.office, phone_numbers: "manage" as const };
      expect(presetForPermissions(edited)).toBe("custom");
    });
  });
});
