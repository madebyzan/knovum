import type { SpaceImportContext } from "../../assets/import-contract";
import { useSpaceStore } from "../space-store";

export function spaceImportContext(): SpaceImportContext {
  const store = useSpaceStore();

  return {
    ensureImportTarget: async (spaceId) => {
      if (store.activeSpaceId !== spaceId) return;
      await store.ensureActiveSpacePersisted();
    },
    createPendingContentForSpace: store.createPendingContentForSpace,
    savePendingNodeContentForSpace: store.savePendingNodeContentForSpace,
    finalizePendingContent: store.finalizePendingContent,
    applyNodeContentForSpace: store.applyNodeContentForSpace,
    discardPendingContent: store.discardPendingContent,
  };
}
