import { onScopeDispose, shallowRef, watch, type MaybeRefOrGetter } from "vue";
import { toValue } from "vue";

const activeReasonsByTab = new Map<string, Set<string>>();
const loadingRevision = shallowRef(0);

function setTabLoadingReason(tabId: string, reason: string, loading: boolean) {
  let reasons = activeReasonsByTab.get(tabId);
  if (loading) {
    if (!reasons) {
      reasons = new Set();
      activeReasonsByTab.set(tabId, reasons);
    }
    if (reasons.has(reason)) return;
    reasons.add(reason);
    loadingRevision.value += 1;
    return;
  }
  if (!reasons || !reasons.delete(reason)) return;
  if (reasons.size === 0) activeReasonsByTab.delete(tabId);
  loadingRevision.value += 1;
}

/** Reactive check used by the workbench tab strip to render one consistent loading bar for all tabs. */
export function isEditorTabLoading(tabId: string): boolean {
  void loadingRevision.value;
  return (activeReasonsByTab.get(tabId)?.size ?? 0) > 0;
}

/**
 * Registers one scoped loading reason (e.g. `"mount"` or `"bootstrap"`) for an editor tab and
 * automatically clears it when the condition turns false, the tab changes, or the scope disposes.
 */
export function useEditorTabLoading(
  tabId: MaybeRefOrGetter<string>,
  reason: string,
  loading: MaybeRefOrGetter<boolean>,
) {
  let heldTabId: string | undefined;

  function release() {
    if (!heldTabId) return;
    const previous = heldTabId;
    heldTabId = undefined;
    setTabLoadingReason(previous, reason, false);
  }

  watch(
    () => [toValue(tabId), toValue(loading)] as const,
    ([id, isLoading]) => {
      if (heldTabId && heldTabId !== id) release();
      if (isLoading) {
        heldTabId = id;
        setTabLoadingReason(id, reason, true);
      } else {
        release();
      }
    },
    { immediate: true },
  );

  onScopeDispose(release);
}
