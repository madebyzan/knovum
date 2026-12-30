import { defineStore } from "pinia";
import { computed, onScopeDispose, shallowRef } from "vue";

import type { CloudAccountSnapshot } from "../../shared/contracts/generated/settings/CloudAccountSnapshot";
import { getErrorMessage } from "../errors/error-format";
import { createAsyncDisposer } from "../lifecycle/async-disposer";
import {
  completeCloudAuthCode,
  fetchCloudAccountSnapshot,
  listenCloudAccountChanged,
  revokeCloudDevice,
  signOutCloudAccount,
  startCloudBrowserAuth,
} from "./cloud-account-ipc";

const FRESHNESS_TTL_MS = 30_000;

export const useCloudAccountStore = defineStore("cloud-account", () => {
  const snapshot = shallowRef<CloudAccountSnapshot>();
  const loading = shallowRef(false);
  const loaded = shallowRef(false);
  const loadError = shallowRef<unknown>();
  const authDialogOpen = shallowRef(false);
  const browserAuthStarting = shallowRef(false);
  const browserAuthError = shallowRef("");
  const signingOut = shallowRef(false);
  let listening = false;
  let lastLoadedAtMs = 0;
  let pendingRefresh: Promise<CloudAccountSnapshot | undefined> | undefined;
  const eventSubscription = createAsyncDisposer();

  const signedIn = computed(() => Boolean(snapshot.value?.signedIn));
  const user = computed(() => snapshot.value?.user ?? undefined);
  const entitlements = computed(() => snapshot.value?.entitlements ?? undefined);

  function ensureEventSubscription() {
    if (listening) return;
    listening = true;
    void eventSubscription
      .attach(
        listenCloudAccountChanged(() => {
          void refresh();
        }),
      )
      .catch(() => {
        listening = false;
      });
  }

  onScopeDispose(() => {
    listening = false;
    eventSubscription.dispose();
  });

  async function refresh(): Promise<CloudAccountSnapshot | undefined> {
    ensureEventSubscription();
    if (pendingRefresh) return pendingRefresh;
    loading.value = true;
    loadError.value = undefined;
    pendingRefresh = fetchCloudAccountSnapshot()
      .then((next) => {
        snapshot.value = next;
        loaded.value = true;
        lastLoadedAtMs = Date.now();
        if (next.signedIn) {
          authDialogOpen.value = false;
          browserAuthError.value = "";
        }
        return next;
      })
      .catch((cause) => {
        loadError.value = cause;
        return undefined;
      })
      .finally(() => {
        loading.value = false;
        pendingRefresh = undefined;
      });
    return pendingRefresh;
  }

  async function ensureLoaded(): Promise<void> {
    if (loaded.value) return;
    await refresh();
  }

  async function ensureFresh(): Promise<void> {
    if (loaded.value && Date.now() - lastLoadedAtMs < FRESHNESS_TTL_MS) return;
    await refresh();
  }

  async function startBrowserSignIn(): Promise<string | undefined> {
    ensureEventSubscription();
    if (browserAuthStarting.value) return undefined;
    browserAuthStarting.value = true;
    browserAuthError.value = "";
    try {
      const result = await startCloudBrowserAuth();
      return result.authorizationUrl;
    } catch (cause) {
      browserAuthError.value = getErrorMessage(cause);
      return undefined;
    } finally {
      browserAuthStarting.value = false;
    }
  }

  function openAuthDialog() {
    authDialogOpen.value = true;
    void startBrowserSignIn();
  }

  function closeAuthDialog() {
    authDialogOpen.value = false;
    browserAuthError.value = "";
  }

  async function finishManualCode(code: string): Promise<CloudAccountSnapshot> {
    const next = await completeCloudAuthCode(code);
    snapshot.value = next;
    loaded.value = true;
    lastLoadedAtMs = Date.now();
    loadError.value = undefined;
    if (next.signedIn) {
      authDialogOpen.value = false;
      browserAuthError.value = "";
    }
    return next;
  }

  async function signOut(): Promise<void> {
    if (signingOut.value) return;
    signingOut.value = true;
    try {
      await signOutCloudAccount();
      await refresh();
    } finally {
      signingOut.value = false;
    }
  }

  async function revokeDevice(deviceId: string): Promise<void> {
    await revokeCloudDevice(deviceId);
    await refresh();
  }

  return {
    snapshot,
    loading,
    loaded,
    loadError,
    authDialogOpen,
    browserAuthStarting,
    browserAuthError,
    signingOut,
    signedIn,
    user,
    entitlements,
    openAuthDialog,
    closeAuthDialog,
    refresh,
    ensureLoaded,
    ensureFresh,
    startBrowserSignIn,
    finishManualCode,
    signOut,
    revokeDevice,
  };
});
