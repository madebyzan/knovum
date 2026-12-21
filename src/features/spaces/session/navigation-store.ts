import { defineStore } from "pinia";
import { ref, shallowRef } from "vue";

import type { ConversationScope } from "../model/conversations/conversation-scope";
import type { KnowledgeLocator } from "../model/knowledge/schema/chunk";

export interface RevealRequest {
  ids: string[];
  nonce: number;
  mode: "ensure-visible" | "focus";
}

export interface ViewportRequest {
  viewport: { x: number; y: number; zoom: number };
  nonce: number;
}

export type CanvasZoomMode = "in" | "out" | "selection" | "fit";

export interface ZoomRequest {
  mode: CanvasZoomMode;
  nonce: number;
}

export interface EditorLocateRequest {
  nodeId: string;
  locator: KnowledgeLocator;
  nonce: number;
}

export interface SceneCue {
  sceneId: string;
  title: string;
  action: "saved" | "opened" | "updated";
  zoom: number;
  nonce: number;
}

export function createSpaceNavigationState() {
  return {
    findOpen: ref(false),
    globalFindOpen: ref(false),
    knowledgeHealthOpen: shallowRef(false),
    askScopeRequest: ref<{
      scope: ConversationScope;
      restart: boolean;
      nodeIds: string[];
      quote?: string;
      conversationId?: string;
      nonce: number;
    }>(),
    askScopeNonce: ref(0),
    insertionPoint: ref({ x: 96, y: 84 }),
    revealRequest: ref<RevealRequest>(),
    viewportRequest: ref<ViewportRequest>(),
    zoomRequest: ref<ZoomRequest>(),
    selectionClearNonce: ref(0),
    sceneCue: ref<SceneCue>(),
    editorLocateRequest: ref<EditorLocateRequest>(),
    canvasFocusIds: ref<string[]>([]),
    activeSceneId: ref<string | undefined>(),
    outlineExpandedIds: shallowRef<string[]>([]),
    outlineFocusRequest: shallowRef(0),
    outlineRenameStructureNodeId: shallowRef<string | null>(null),
    minimapOpen: ref(false),
  };
}

export const useSpaceNavigationStore = defineStore("spaces-navigation", () => createSpaceNavigationState());
