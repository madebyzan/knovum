import pLimit from "p-limit";
import { storeToRefs } from "pinia";
import { computed } from "vue";

import type { ArchiveSettingsContract } from "../../shared/contracts/archive-settings";
import { canvasViewStateOperations } from "./canvas/konva/persistence/canvas-view-state";
import { useSpaceStore } from "./session/space-store";

const permanentDeletions = pLimit(2);

export function useSpaceArchiveSettings(): ArchiveSettingsContract {
  const store = useSpaceStore();
  const { spaces } = storeToRefs(store);
  const archivedSpaces = computed(() =>
    spaces.value.filter((space) => space.archivedAt !== null).map(({ id, title }) => ({ id, title })),
  );
  async function deleteSpaceAndForgetView(spaceId: string) {
    await store.permanentlyDeleteSpace(spaceId);
    canvasViewStateOperations.forget(spaceId);
  }
  return {
    spaces: archivedSpaces,
    initialize: (inboxTitle) => store.initialize(inboxTitle),
    restore: (spaceId) => store.unarchiveSpace(spaceId),
    permanentlyDelete: deleteSpaceAndForgetView,
    permanentlyDeleteAll: async () => {
      const ids = archivedSpaces.value.map(({ id }) => id);
      await Promise.all(ids.map((id) => permanentDeletions(() => deleteSpaceAndForgetView(id))));
    },
  };
}
