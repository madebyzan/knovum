import { union, without } from "es-toolkit";
import { storeToRefs } from "pinia";
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { useNodeOperationGate } from "../../canvas/host/use-node-operation-gate";
import { selectedTagCounts, spaceTagCounts, suggestTags } from "../../knowledge/presentation/tag-projections";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { createTagChanges } from "../../model/nodes/tag-changes";
import { useSpaceStore } from "../../session/space-store";

/**
 * Single-node inline tag editor state shared across reading and document-editing surfaces.
 * Keeps tag persistence and space-wide suggestions consistent with `SpaceTags`.
 */
export function useNodeInlineTags(node: MaybeRefOrGetter<SpaceCanvasNode>) {
  const store = useSpaceStore();
  const { nodes } = storeToRefs(store);
  const nodeOperations = useNodeOperationGate();

  const draft = shallowRef("");
  const saving = shallowRef(false);

  const targetNode = computed(() => toValue(node));
  const tags = computed<readonly string[]>(() => targetNode.value.data.tags ?? []);
  const canEdit = computed(() => {
    if (saving.value) return false;
    if (nodeOperations.allows("edit")) return true;
    const active = nodeOperations.active.value;
    return active?.kind === "document-edit" && active.nodeId === targetNode.value.id;
  });
  const selectionCounts = computed(() => selectedTagCounts([targetNode.value]));
  const allTagCounts = computed(() => spaceTagCounts(nodes.value));
  const suggestions = computed(() => suggestTags(draft.value, allTagCounts.value, selectionCounts.value));

  watch(
    () => targetNode.value.id,
    () => {
      draft.value = "";
    },
  );

  async function updateTags(update: (current: readonly string[]) => string[]): Promise<boolean> {
    if (!canEdit.value) return false;
    const changes = createTagChanges([targetNode.value], update);
    if (!changes.length) return true;
    saving.value = true;
    try {
      await store.updateNodeContents(changes);
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    } finally {
      saving.value = false;
    }
  }

  async function addTag(value = draft.value): Promise<boolean> {
    const normalized = value.trim();
    const spaceId = store.activeSpaceId;
    const initialDraft = draft.value;
    if (!normalized || !spaceId) return false;
    const saved = await updateTags((current) => union(current, [normalized]));
    if (saved && store.activeSpaceId === spaceId && draft.value === initialDraft) draft.value = "";
    return saved;
  }

  function removeTag(tag: string): Promise<boolean> {
    return updateTags((current) => without(current, tag));
  }

  return {
    tags,
    draft,
    saving,
    canEdit,
    suggestions,
    addTag,
    removeTag,
  };
}
