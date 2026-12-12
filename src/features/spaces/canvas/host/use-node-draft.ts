import { computed, onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { useNodeOperationDraftsStore } from "../../session/node-operation-drafts-store";
import { useNodeOperationGate } from "./use-node-operation-gate";

export function useNodeDraft(nodeId: MaybeRefOrGetter<string>) {
  const gate = useNodeOperationGate();
  const drafts = useNodeOperationDraftsStore();
  const lease = shallowRef<number>();
  const available = computed(() => gate.allows("edit"));
  const canContinue = computed(() => lease.value !== undefined || available.value);

  function begin() {
    if (lease.value) return true;
    if (!available.value) return false;
    lease.value = drafts.begin(toValue(nodeId));
    return lease.value !== undefined;
  }

  function end() {
    if (lease.value !== undefined) drafts.end(lease.value);
    lease.value = undefined;
  }

  watch(() => toValue(nodeId), end);
  onBeforeUnmount(end);
  return { available, canContinue, begin, end };
}
