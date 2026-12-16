import { onScopeDispose, readonly, shallowRef, watch, type Ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";

interface ConversationSpaceRestorationOptions {
  spaceId: Ref<string | undefined>;
  reset: () => void;
  captureSpace?: (spaceId: string) => void;
  restoreCachedSpace?: (spaceId: string) => boolean;
  restoreDraft: (spaceId?: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  syncSelected?: () => Promise<void>;
  restoreTask: (spaceId: string) => Promise<void>;
}

export function useConversationSpaceRestoration(input: ConversationSpaceRestorationOptions) {
  const error = shallowRef<string>();
  let generation = 0;

  function isCurrent(requested: number, spaceId: string | undefined) {
    return generation === requested && input.spaceId.value === spaceId;
  }

  async function runRestoreSteps(
    requested: number,
    spaceId: string | undefined,
    restoredFromCache: boolean,
  ) {
    await input.restoreDraft(spaceId);
    if (!isCurrent(requested, spaceId)) return;
    await input.refresh();
    if (!isCurrent(requested, spaceId)) return;
    if (restoredFromCache && input.syncSelected) {
      await input.syncSelected();
      if (!isCurrent(requested, spaceId)) return;
    }
    if (spaceId) await input.restoreTask(spaceId);
    if (isCurrent(requested, spaceId)) error.value = undefined;
  }

  async function restoreSpace(spaceId: string | undefined) {
    const requested = ++generation;
    const restoredFromCache = Boolean(spaceId && input.restoreCachedSpace?.(spaceId));
    if (!restoredFromCache) input.reset();
    error.value = undefined;
    try {
      await runRestoreSteps(requested, spaceId, restoredFromCache);
    } catch (cause) {
      if (isCurrent(requested, spaceId)) error.value = getErrorMessage(cause);
    }
  }

  watch(
    input.spaceId,
    (nextSpaceId, prevSpaceId) => {
      if (prevSpaceId && prevSpaceId !== nextSpaceId) input.captureSpace?.(prevSpaceId);
      void restoreSpace(nextSpaceId);
    },
    { immediate: true, flush: "sync" },
  );
  onScopeDispose(() => {
    generation += 1;
  });
  return { error: readonly(error) };
}
