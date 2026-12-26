import { cloneDeep } from "es-toolkit";
import pLimit from "p-limit";
import { computed, shallowRef } from "vue";

interface IntegrationStateOptions<T> {
  initial: T;
  load: () => Promise<T>;
  save: (value: T) => Promise<void>;
  reset: () => Promise<void>;
}

/**
 * Single-source-of-truth transactional settings state.
 * Components read `value` (readonly); all writes flow through `commit(updater)` which
 * validates, persists atomically, and rolls back automatically on failure — eliminating
 * debounced partial writes and silent state desync.
 */
export function useIntegrationSettingsState<T>(options: IntegrationStateOptions<T>) {
  const state = shallowRef<T>(cloneDeep(options.initial));
  const loaded = shallowRef(false);
  const loading = shallowRef(false);
  const saving = shallowRef(false);
  const loadError = shallowRef<unknown>();
  const saveError = shallowRef<unknown>();
  let loadPromise: Promise<void> | undefined;
  let pendingReset: Promise<void> | undefined;
  const serialize = pLimit(1);

  async function load() {
    loaded.value = false;
    loading.value = true;
    loadError.value = undefined;
    try {
      await serialize(async () => {
        state.value = await options.load();
        saveError.value = undefined;
        loaded.value = true;
      });
    } catch (error) {
      loadError.value = error;
    } finally {
      loading.value = false;
    }
  }

  function ensureLoaded() {
    if (pendingReset) return pendingReset;
    if (loaded.value) return Promise.resolve();
    loadPromise ??= load().finally(() => {
      loadPromise = undefined;
    });
    return loadPromise;
  }

  async function commit(mutator: (draft: T) => void): Promise<void> {
    await pendingReset;
    await loadPromise;
    if (!loaded.value) {
      throw loadError.value ?? new Error("Integration settings are not loaded");
    }
    return serialize(async () => {
      const previous = cloneDeep(state.value);
      const next = cloneDeep(state.value);
      mutator(next);
      saving.value = true;
      saveError.value = undefined;
      try {
        await options.save(next);
        state.value = next;
      } catch (error) {
        state.value = previous;
        saveError.value = error;
        throw error;
      } finally {
        saving.value = false;
      }
    });
  }

  async function flush(): Promise<void> {
    await pendingReset;
    await loadPromise;
    if (!loaded.value) return;
    return serialize(async () => {
      if (saveError.value) throw saveError.value;
    });
  }

  function reset(): Promise<void> {
    if (pendingReset) return pendingReset;
    const wasLoaded = loaded.value;
    loaded.value = false;
    loading.value = true;
    pendingReset = serialize(async () => {
      try {
        await options.reset();
        state.value = cloneDeep(options.initial);
        loadError.value = undefined;
        saveError.value = undefined;
        loaded.value = true;
      } catch (error) {
        loaded.value = wasLoaded;
        loadError.value = error;
        throw error;
      } finally {
        loading.value = false;
      }
    }).finally(() => {
      pendingReset = undefined;
    });
    return pendingReset;
  }

  function reload() {
    if (pendingReset) return pendingReset;
    loaded.value = false;
    return ensureLoaded();
  }

  return {
    value: computed<T>(() => state.value),
    ready: computed(() => loaded.value && !loading.value),
    loading,
    saving,
    loadError,
    saveError,
    ensureLoaded,
    reload,
    commit,
    flush,
    reset,
  };
}
