import { ensureLocaleLoaded, i18n, systemLocale, type AppLocale } from "../foundation/i18n/instance";
import { readPreferredAppearance } from "./quick-capture-ipc";

function applyTheme(theme?: string): void {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = theme === "dark" || (theme !== "light" && prefersDark);
  document.documentElement.classList.toggle("dark", dark);
}

/**
 * Synchronizes Quick Capture's theme and locale with the user's persisted preferences.
 * Called on initial mount and every time the pre-warmed window is shown.
 */
export async function syncQuickCaptureAppearance(): Promise<void> {
  const prefs = await readPreferredAppearance();
  applyTheme(prefs.theme);

  const resolvedLocale: AppLocale =
    prefs.locale && prefs.locale !== "system"
      ? (prefs.locale as AppLocale)
      : systemLocale(navigator.language);
  await ensureLocaleLoaded(resolvedLocale);
  if (i18n.global.locale.value !== resolvedLocale) {
    i18n.global.locale.value = resolvedLocale;
  }
}
