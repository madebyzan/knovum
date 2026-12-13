import { defineStore } from "pinia";
import { shallowRef } from "vue";

/** Tracks which selected canvas node currently owns the anchored document translation popover. */
export const useNodeTranslationSessionStore = defineStore("space-node-translation", () => {
  const nodeId = shallowRef<string>();

  function open(targetNodeId: string) {
    nodeId.value = targetNodeId;
  }

  function close() {
    nodeId.value = undefined;
  }

  return { nodeId, open, close };
});
