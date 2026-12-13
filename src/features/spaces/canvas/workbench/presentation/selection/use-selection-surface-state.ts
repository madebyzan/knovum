import { computed, shallowRef, watch } from "vue";

import { useImageRemovalSessionStore } from "../../../../derivation/image-removal-session-store";
import { useImageEditSessionStore } from "../../../../image-editing/image-edit-session-store";
import { getCanvasEditorSession } from "../../../../session/canvas/editor-session";
import { useSpaceStore } from "../../../../session/space-store";
import {
  NODE_SPEECH_OPERATIONS,
  type NodeSpeechOperation,
} from "../../../../speech/shared/presentation/node-speech-operations";
import { useNodeTranslationSessionStore } from "../../../../translation/translation-session-store";
import { useNodeOperationGate } from "../../../host/use-node-operation-gate";

/** Keeps selection controls attached to the owning capability interaction. */
export function useSelectionSurfaceState() {
  const store = useSpaceStore();
  const editorSession = getCanvasEditorSession();
  const nodeOperations = useNodeOperationGate();
  const imageEdit = useImageEditSessionStore();
  const imageRemoval = useImageRemovalSessionStore();
  const translationSession = useNodeTranslationSessionStore();
  const angleNodeId = shallowRef<string>();
  const speechOperation = shallowRef<NodeSpeechOperation>();
  const compactEditor = computed(() =>
    Boolean(
      imageRemoval.active ||
      ["image-comment", "image-selection"].includes(nodeOperations.active.value?.kind ?? ""),
    ),
  );

  const selectionKey = computed(() => {
    const { nodeIds, structureNodeIds, relationIds } = editorSession.selection.value;
    return [...nodeIds, ...structureNodeIds, ...relationIds].join("|");
  });
  const kind = computed(() => {
    const tool = imageEdit.active?.tool;
    if (speechOperation.value) return NODE_SPEECH_OPERATIONS[speechOperation.value].surface;
    if (translationSession.nodeId) return "inspector";
    if (["adjust", "crop"].includes(tool ?? "") || angleNodeId.value) return "inspector";
    if (compactEditor.value) return "compact-editor";
    return tool ? "compact-editor" : "actions";
  });
  const showActions = computed(() => {
    const operation = nodeOperations.active.value;
    return (
      !operation ||
      operation.kind === "image-edit" ||
      operation.kind === "image-removal" ||
      operation.kind === "image-comment" ||
      operation.kind === "image-selection"
    );
  });
  watch(
    [selectionKey, () => imageEdit.active?.tool, () => imageRemoval.active?.nodeId],
    () => (angleNodeId.value = undefined),
  );
  watch([selectionKey, () => store.activeSpaceId], ([, nextSpaceId], [, previousSpaceId]) => {
    speechOperation.value = undefined;
    if (nextSpaceId !== previousSpaceId) {
      translationSession.close();
      return;
    }
    const selected = editorSession.selection.value.nodeIds;
    if (translationSession.nodeId && (selected.length !== 1 || selected[0] !== translationSession.nodeId)) {
      translationSession.close();
    }
  });
  return { angleNodeId, speechOperation, selectionKey, kind, showActions };
}
