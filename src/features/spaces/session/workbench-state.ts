import { getActivePinia, storeToRefs } from "pinia";
import { ref, shallowRef } from "vue";

import type { CanvasBackgroundPattern } from "../../../shared/contracts/generated/core/CanvasBackgroundPattern";
import type { RelationKind } from "../../../shared/contracts/generated/spaces/RelationKind";
import type { RelationStatus } from "../../../shared/contracts/generated/spaces/RelationStatus";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { SpaceSavedViewFilter } from "../model/knowledge/saved-view-filter";
import {
  createSpaceNavigationState,
  useSpaceNavigationStore,
  type CanvasZoomMode,
  type RevealRequest,
  type SceneCue,
  type ViewportRequest,
  type ZoomRequest,
} from "./navigation-store";
import { createSpaceReaderState, useSpaceReaderStore } from "./reader-store";
import { DEFAULT_RELATION_STATUS_FILTER } from "./space-view-session";

export type { CanvasZoomMode, RevealRequest, SceneCue, ViewportRequest, ZoomRequest };
export type SpaceRightSidebarMode = "chat" | "browser";

export interface EmbeddedPublishBrowserIntent {
  platformId?: SocialPlatformId | undefined;
  url?: string | undefined;
  autoFill?: boolean | undefined;
  nonce: number;
}

export function createSpaceUiState() {
  const hasPinia = Boolean(getActivePinia());
  const reader = hasPinia ? storeToRefs(useSpaceReaderStore()) : createSpaceReaderState();
  const navigation = hasPinia ? storeToRefs(useSpaceNavigationStore()) : createSpaceNavigationState();
  return {
    ...navigation,
    ...reader,
    backgroundPattern: shallowRef<CanvasBackgroundPattern>(),
    thumbnailDirty: ref(false),
    relationKindFilter: ref<RelationKind[]>([]),
    relationStatusFilter: ref<RelationStatus[]>([...DEFAULT_RELATION_STATUS_FILTER]),
    savedQueryFilter: ref<SpaceSavedViewFilter>({}),
    publishTargetNodeIds: shallowRef<string[] | undefined>(),
    rightSidebarMode: ref<SpaceRightSidebarMode>("chat"),
    publishBrowserIntent: shallowRef<EmbeddedPublishBrowserIntent | undefined>(),
  };
}
