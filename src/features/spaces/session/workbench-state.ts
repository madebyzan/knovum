import { getActivePinia, storeToRefs } from "pinia";
import { ref, shallowRef } from "vue";

import type { CanvasBackgroundPattern } from "../../../shared/contracts/generated/core/CanvasBackgroundPattern";
import type { RelationKind } from "../../../shared/contracts/generated/spaces/RelationKind";
import type { RelationStatus } from "../../../shared/contracts/generated/spaces/RelationStatus";
import type { SpaceSavedViewFilter } from "../model/knowledge/saved-view-filter";
import { createSpaceReaderState, useSpaceReaderStore } from "../reading/reader-store";
import {
  createSpaceNavigationState,
  useSpaceNavigationStore,
  type CanvasZoomMode,
  type RevealRequest,
  type SceneCue,
  type ViewportRequest,
  type ZoomRequest,
} from "../workspace/navigation-store";
import { DEFAULT_RELATION_STATUS_FILTER } from "../workspace/space-view-session";

export type { CanvasZoomMode, RevealRequest, SceneCue, ViewportRequest, ZoomRequest };

export function createSpaceUiState() {
  const hasPinia = Boolean(getActivePinia());
  const reader = hasPinia ? storeToRefs(useSpaceReaderStore()) : createSpaceReaderState();
  const navigation = hasPinia ? storeToRefs(useSpaceNavigationStore()) : createSpaceNavigationState();
  return {
    ...navigation,
    ...reader,
    backgroundPattern: shallowRef<CanvasBackgroundPattern>(),
    thumbnailDirty: ref(true),
    relationKindFilter: ref<RelationKind[]>([]),
    relationStatusFilter: ref<RelationStatus[]>([...DEFAULT_RELATION_STATUS_FILTER]),
    savedQueryFilter: ref<SpaceSavedViewFilter>({}),
  };
}
