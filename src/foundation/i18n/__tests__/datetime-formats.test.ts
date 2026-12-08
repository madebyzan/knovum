import { describe, expect, it, vi } from "vitest";

import { SUPPORTED_LOCALES } from "../../../locales/locale-loader";
import { i18n } from "../instance";

describe("i18n datetime formats", () => {
  it("formats dates with short and medium formats across all locales without warnings", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const date = new Date("2026-10-19T12:00:00Z");

    try {
      for (const locale of SUPPORTED_LOCALES) {
        i18n.global.locale.value = locale;
        const shortFormatted = i18n.global.d(date, "short");
        const mediumFormatted = i18n.global.d(date, "medium");

        expect(shortFormatted).toBeTruthy();
        expect(mediumFormatted).toBeTruthy();
      }
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });
});
