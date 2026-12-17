import { getCurrentWindow, type Theme } from "@tauri-apps/api/window";
import { locale as getOsLocale, platform } from "@tauri-apps/plugin-os";
import { LazyStore } from "@tauri-apps/plugin-store";

import { ensureLocaleLoaded, i18n, systemLocale, type AppLocale } from "../../foundation/i18n/instance";
import { decodePreferences, type Preferences } from "../../foundation/preferences/schema/preferences";
import { preferenceDefaults } from "../../shared/contracts/generated/core/contract-values";

const settingsStore = new LazyStore("settings.json", { autoSave: false });
let currentSystemTheme: Theme = "light";
let currentPreferences: Preferences = preferenceDefaults;
let themeListenerBound = false;

function resolveTheme(theme: Preferences["theme"]): Theme {
  return theme === "system" ? currentSystemTheme : theme;
}

function resolveLocale(locale: Preferences["locale"], osLocale: string | null): AppLocale {
  return locale === "system" ? systemLocale(osLocale ?? navigator.language) : locale;
}

function applyDocumentAppearance(preferences: Preferences, locale: AppLocale): void {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(preferences.theme);
  root.dataset.density = preferences.density;
  root.dataset.textSize = preferences.textSize;
  root.lang = locale;
  if (i18n.global.locale.value !== locale) {
    i18n.global.locale.value = locale;
  }
}

async function readPreferences(): Promise<Preferences> {
  try {
    const raw = await settingsStore.get<unknown>("preferences");
    return raw === undefined || raw === null ? preferenceDefaults : decodePreferences(raw);
  } catch {
    return preferenceDefaults;
  }
}

/**
 * Initializes platform dataset attributes, OS theme listener, and persisted appearance.
 */
export async function installQuickCaptureAppearance(): Promise<void> {
  document.documentElement.dataset.platform = platform();
  if (!themeListenerBound) {
    themeListenerBound = true;
    const win = getCurrentWindow();
    void win
      .onThemeChanged(({ payload }) => {
        currentSystemTheme = payload;
        if (currentPreferences.theme === "system") {
          document.documentElement.dataset.theme = payload;
        }
      })
      .catch(() => {
        themeListenerBound = false;
      });
  }
  await syncQuickCaptureAppearance();
}

/**
 * Synchronizes Quick Capture's theme, density, text size, and locale with persisted preferences.
 * Called on initial mount and every time the pre-warmed window is shown.
 */
export async function syncQuickCaptureAppearance(): Promise<void> {
  const win = getCurrentWindow();
  const [windowTheme, osLocale, preferences] = await Promise.all([
    win.theme().catch(() => null),
    getOsLocale().catch(() => null),
    readPreferences(),
  ]);
  const mediaDark = globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  currentSystemTheme = windowTheme ?? (mediaDark ? "dark" : "light");
  currentPreferences = preferences;

  const resolvedLocale = resolveLocale(preferences.locale, osLocale);
  await Promise.all([
    win.setTheme(preferences.theme === "system" ? null : preferences.theme).catch(() => undefined),
    ensureLocaleLoaded(resolvedLocale),
  ]);
  applyDocumentAppearance(preferences, resolvedLocale);
}
