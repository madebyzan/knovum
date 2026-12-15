import { LazyStore } from "@tauri-apps/plugin-store";
import { defineStore } from "pinia";
import { computed, shallowRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { textEmbeddingReady } from "../../../foundation/runtime/local-resources";
import { useLocalResourcesQuery } from "../../../foundation/runtime/use-local-resources-query";
import { prepareTextEmbedding } from "../knowledge/indexing/prepare-text-embedding";
import { startKnowledgeIndexing } from "../knowledge/indexing/start-indexing";
import { useSpaceStore } from "../session/space-store";
import { isKnowledgeIndexingCancelled } from "../structure/indexing/indexing-outcome";
import type { SearchScope } from "./search-match";

export type SemanticEngineStatus = "ready" | "preparing" | "indexing" | "unavailable" | "disabled";

const PREFERENCE_STORE_FILE = "search-preferences.json";
const SEMANTIC_PREFERRED_KEY = "semanticPreferred";

const preferenceStore = new LazyStore(PREFERENCE_STORE_FILE);

const useSemanticSearchPreferenceStore = defineStore("spaces-semantic-search-preference", () => {
  const preferred = shallowRef(true);
  let hydrated = false;

  async function hydrate() {
    if (hydrated) return;
    hydrated = true;
    try {
      const stored = await preferenceStore.get<boolean>(SEMANTIC_PREFERRED_KEY);
      if (typeof stored === "boolean") preferred.value = stored;
    } catch {
      // Non-Tauri test environments or fresh installs fall back to the default (enabled when ready).
    }
  }

  async function setPreferred(next: boolean) {
    preferred.value = next;
    try {
      await preferenceStore.set(SEMANTIC_PREFERRED_KEY, next);
      await preferenceStore.save();
    } catch {
      // Preference remains active in memory for the current session.
    }
  }

  return { preferred, hydrate, setPreferred };
});

export function useSemanticSearch(open: Ref<boolean>, scope: Ref<SearchScope>) {
  const store = useSpaceStore();
  const preferences = useSemanticSearchPreferenceStore();
  const { t } = useI18n();
  const resources = useLocalResourcesQuery();
  const preparing = shallowRef(false);
  const indexing = shallowRef(false);

  void preferences.hydrate();

  const available = computed(() => textEmbeddingReady(resources.data.value));
  const preferred = computed(() => preferences.preferred);
  const active = computed(() => available.value && preferred.value);

  const status = computed<SemanticEngineStatus>(() => {
    if (indexing.value) return "indexing";
    if (preparing.value) return "preparing";
    if (!available.value) return "unavailable";
    if (!preferred.value) return "disabled";
    return "ready";
  });

  function targetSpaceIds(): string[] {
    if (scope.value === "space") return store.activeSpaceId ? [store.activeSpaceId] : [];
    const draftId = store.draftSpace?.id;
    return store.spaces
      .filter((space) => space.archivedAt === null && space.id !== draftId)
      .map((space) => space.id);
  }

  const isCurrentScope = (expectedScope: SearchScope, expectedSpaceId: string | undefined) =>
    open.value &&
    scope.value === expectedScope &&
    (expectedScope !== "space" || store.activeSpaceId === expectedSpaceId);

  async function indexSpaces(spaceIds: readonly string[], isCurrent: () => boolean): Promise<boolean> {
    if (!spaceIds.length) return true;
    indexing.value = true;
    try {
      for (const spaceId of spaceIds) {
        if (!isCurrent()) return false;
        // oxlint-disable-next-line eslint/no-await-in-loop -- Spaces share one local embedding worker and index sequentially.
        await startKnowledgeIndexing(spaceId, t("spaces.search.semantic.indexing")).completion;
      }
      return isCurrent();
    } finally {
      indexing.value = false;
    }
  }

  async function enable() {
    const expectedScope = scope.value;
    const spaceIds = targetSpaceIds();
    if (preparing.value || (expectedScope === "space" && !spaceIds.length)) return;
    const expectedSpaceId = store.activeSpaceId;
    const isCurrent = () => isCurrentScope(expectedScope, expectedSpaceId);
    preparing.value = true;
    try {
      if (!available.value) {
        if (!(await prepareTextEmbedding(t("spaces.search.semantic.preparing"))) || !isCurrent()) return;
      }
      if (await indexSpaces(spaceIds, isCurrent)) {
        await preferences.setPreferred(true);
      }
    } catch (error) {
      if (!isKnowledgeIndexingCancelled(error)) toast.error(getErrorMessage(error));
    } finally {
      preparing.value = false;
    }
  }

  return {
    active,
    available,
    preferred,
    status,
    preparing,
    indexing,
    enable,
    setPreferred: preferences.setPreferred,
  };
}
