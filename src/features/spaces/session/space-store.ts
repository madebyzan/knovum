import { defineStore } from "pinia";
import { onScopeDispose, watch } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import { useSpaceActions } from "./actions/use-space-actions";
import { createSpacePlacement } from "./canvas/navigation-requests";
import { captureActiveCanvasThumbnail } from "./canvas/thumbnail-scheduler";
import type { SpacePersistenceState } from "./persistence-state";
import { isHydratingSpaceContent } from "./retained-space-sessions";
import { createSpaceState, spaceSessionBindings } from "./session-state";
import { syncInboxTitle } from "./space-title-actions";
import { reconcileSpaceViewStructure } from "./space-view-session";

const SETTLED_THUMBNAIL_CAPTURE_MS = 1200;

export const useSpaceStore = defineStore("spaces", () => {
  const state = createSpaceState();
  const placement = createSpacePlacement({
    insertionPoint: state.insertionPoint,
    revealRequest: state.revealRequest,
    viewportRequest: state.viewportRequest,
    zoomRequest: state.zoomRequest,
    selectionClearNonce: state.selectionClearNonce,
    sceneCue: state.sceneCue,
  });
  let settledThumbnailTimer: ReturnType<typeof setTimeout> | undefined;

  function scheduleSettledThumbnailCapture() {
    if (settledThumbnailTimer !== undefined) {
      clearTimeout(settledThumbnailTimer);
      settledThumbnailTimer = undefined;
    }
    const active = state.activeSpace.value;
    if (!active || state.loading.value || state.surface.value.kind !== "canvas") return;
    if (!state.thumbnailDirty.value && active.thumbnailPath) return;
    settledThumbnailTimer = setTimeout(() => {
      settledThumbnailTimer = undefined;
      captureActiveCanvasThumbnail(state);
    }, SETTLED_THUMBNAIL_CAPTURE_MS);
  }

  watch(
    state.surface,
    () => {
      state.editorLocateRequest.value = undefined;
      state.findOpen.value = false;
      state.globalFindOpen.value = false;
      scheduleSettledThumbnailCapture();
    },
    { flush: "sync" },
  );
  watch(
    state.activeSpaceId,
    () => {
      state.knowledgeHealthOpen.value = false;
      scheduleSettledThumbnailCapture();
    },
    { flush: "sync" },
  );
  watch(
    state.editSnapshot,
    (snapshot) => {
      reconcileSpaceViewStructure(state, snapshot.structure);
    },
    { flush: "sync" },
  );
  watch(
    state.scenes,
    (scenes) => {
      if (state.activeSceneId.value && !scenes.some((scene) => scene.id === state.activeSceneId.value)) {
        state.activeSceneId.value = undefined;
      }
    },
    { flush: "sync" },
  );
  watch(
    [state.nodes, state.relations],
    () => {
      if (state.loading.value || !state.ready.value || isHydratingSpaceContent()) return;
      state.thumbnailDirty.value = true;
      scheduleSettledThumbnailCapture();
    },
    { flush: "sync" },
  );
  watch([state.loading, state.thumbnailDirty], () => {
    scheduleSettledThumbnailCapture();
  });
  watch(i18n.global.locale, () => {
    if (!state.ready.value) return;
    void syncInboxTitle(state, i18n.global.t("spaces.space.inbox"));
  });
  onScopeDispose(() => {
    if (settledThumbnailTimer !== undefined) {
      clearTimeout(settledThumbnailTimer);
      settledThumbnailTimer = undefined;
    }
  });
  return {
    ...spaceSessionBindings(state),
    ...placement,
    ...useSpaceActions(state, placement),
    markCanvasOverviewDirty: () => {
      state.thumbnailDirty.value = true;
      scheduleSettledThumbnailCapture();
    },
    /** An unsaved Space has no database row, so nothing may be written for it until it is created. */
    spacePersistence: (spaceId: string): SpacePersistenceState =>
      state.draftSpace.value?.id === spaceId ? "draft" : "persisted",
  };
});
