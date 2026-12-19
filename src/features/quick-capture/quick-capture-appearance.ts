import {
  listenCurrentWindowThemeChanged,
  setCurrentWindowTheme,
  type DesktopWindowTheme,
} from "../../foundation/desktop/current-window";
import { loadHostLocale, getHostPlatform } from "../../foundation/desktop/host-platform";
import { createDesktopStore } from "../../foundation/desktop/key-value-store";
import { ensureLocaleLoaded, i18n, systemLocale, type AppLocale } from "../../foundation/i18n/instance";
import { decodePreferences, type Preferences } from "../../foundation/preferences/schema/preferences";
import { preferenceDefaults } from "../../shared/contracts/generated/core/contract-values";

const settingsStore = createDesktopStore("settings.json", { autoSave: false });
let currentSystemTheme: DesktopWindowTheme = "light";
let currentPreferences: Preferences = preferenceDefaults;
let cachedOsLocale: string | null | undefined;
let lastAppliedWindowTheme: DesktopWindowTheme | null | undefined;
let themeListenerBound = false;

function resolveTheme(theme: Preferences["theme"]): DesktopWindowTheme {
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

async function resolveOsLocaleCached(): Promise<string | null> {
  if (cachedOsLocale === undefined) {
    cachedOsLocale = await loadHostLocale().catch(() => null);
  }
  return cachedOsLocale;
}

/**
 * Initializes platform dataset attributes, OS theme listener, and persisted appearance.
 */
export async function installQuickCaptureAppearance(): Promise<void> {
  document.documentElement.dataset.platform = getHostPlatform();
  if (!themeListenerBound) {
    themeListenerBound = true;
    void listenCurrentWindowThemeChanged((theme) => {
      currentSystemTheme = theme;
      if (currentPreferences.theme === "system") {
        document.documentElement.dataset.theme = theme;
      }
    }).catch(() => {
      themeListenerBound = false;
    });
  }
  await syncQuickCaptureAppearance();
}

/**
 * Synchronizes Quick Capture's theme, density, text size, and locale with persisted preferences.
 * Caches OS locale and window theme to avoid redundant IPC round-trips on repeat opens.
 */
export async function syncQuickCaptureAppearance(): Promise<void> {
  const [osLocale, preferences] = await Promise.all([resolveOsLocaleCached(), readPreferences()]);
  const mediaDark = globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  currentSystemTheme = mediaDark ? "dark" : "light";
  currentPreferences = preferences;

  const targetWindowTheme = preferences.theme === "system" ? null : preferences.theme;
  const resolvedLocale = resolveLocale(preferences.locale, osLocale);
  const tasks: Promise<unknown>[] = [ensureLocaleLoaded(resolvedLocale)];
  if (lastAppliedWindowTheme !== targetWindowTheme) {
    lastAppliedWindowTheme = targetWindowTheme;
    tasks.push(setCurrentWindowTheme(targetWindowTheme).catch(() => undefined));
  }
  await Promise.all(tasks);
  applyDocumentAppearance(preferences, resolvedLocale);
}
