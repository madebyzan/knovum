import { defineStore } from "pinia";
import { shallowRef } from "vue";

import { loadDesktopStore, type DesktopKeyValueStore } from "../desktop/key-value-store";
import { i18n } from "../i18n/instance";
import { invokeCommand } from "../ipc/invoke-command";

type PersistedPreferences = {
  enabled: boolean;
  installationId: string | null;
  lastSentDate: string | null;
};

type AnalyticsDeliveryResult = "sent" | "not_configured" | "unavailable" | "disabled";

const STORE_FILE = "analytics-consent.json";
const STORE_KEY = "consent";

export const useAnalyticsPreferencesStore = defineStore("analytics-preferences", () => {
  const enabled = shallowRef(false);
  const ready = shallowRef(false);
  let installationId: string | null = null;
  let lastSentDate: string | null = null;
  let persistence: DesktopKeyValueStore | undefined;
  let attemptedThisRun = false;

  async function getPersistence() {
    persistence ??= await loadDesktopStore(STORE_FILE, { autoSave: false });
    return persistence;
  }

  async function persistPreferences(preferences: PersistedPreferences) {
    const store = await getPersistence();
    await store.set(STORE_KEY, preferences);
    await store.save();
  }

  async function load() {
    try {
      const store = await getPersistence();
      const preferences = await store.get<PersistedPreferences>(STORE_KEY);

      if (preferences) {
        enabled.value = preferences.enabled;
        installationId = preferences.installationId;
        lastSentDate = preferences.lastSentDate;
      } else {
        const defaults: PersistedPreferences = {
          enabled: true,
          installationId: globalThis.crypto.randomUUID(),
          lastSentDate: null,
        };
        await persistPreferences(defaults);
        enabled.value = defaults.enabled;
        installationId = defaults.installationId;
        lastSentDate = defaults.lastSentDate;
      }
    } catch {
      enabled.value = false;
      installationId = null;
      lastSentDate = null;
    } finally {
      ready.value = true;
    }
  }

  async function setEnabled(next: boolean) {
    if (!ready.value) throw new Error("Usage analytics preferences have not been loaded.");

    const nextPreferences: PersistedPreferences = next
      ? {
          enabled: true,
          installationId: installationId ?? globalThis.crypto.randomUUID(),
          lastSentDate,
        }
      : {
          enabled: false,
          installationId: null,
          lastSentDate,
        };

    await persistPreferences(nextPreferences);
    enabled.value = nextPreferences.enabled;
    installationId = nextPreferences.installationId;
    lastSentDate = nextPreferences.lastSentDate;
    attemptedThisRun = false;
  }

  async function recordAppStarted(): Promise<AnalyticsDeliveryResult> {
    if (!ready.value || !enabled.value || !installationId) return "disabled";

    const today = new Date().toISOString().slice(0, 10);
    if (attemptedThisRun || lastSentDate === today) return "disabled";
    attemptedThisRun = true;

    try {
      const result = await invokeCommand<AnalyticsDeliveryResult>("plugin:desktop|track_app_started", {
        installationId,
        locale: i18n.global.locale.value,
      });
      if (result === "sent") {
        lastSentDate = today;
        await persistPreferences({
          enabled: true,
          installationId,
          lastSentDate,
        });
      }
      return result;
    } catch {
      return "unavailable";
    }
  }

  return { enabled, ready, load, setEnabled, recordAppStarted };
});
