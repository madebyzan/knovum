import type { Ref } from "vue";

import type { CanvasViewport } from "../canvas/core/contracts/canvas-editor-port";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceRelation } from "../model/relations/relation";
import type { SpaceScene } from "../model/scenes/scene";
import type { Space } from "../model/space";
import type { SpaceEditSnapshot } from "../model/structure/schema/edit-snapshot";
import type { ReversibleSpaceChange, SpaceHistoryState } from "../structure/history/stack";
import type { createEditorSessions } from "./editor-sessions";
import type { SpaceSessionContent } from "./space-projection";
import type { SavedSpaceViewSession, SpaceViewRefs, SpaceViewSession } from "./space-view-session";
import type { SpaceWorkbenchTabState } from "./workbench-tab-state";

export interface SpaceSessionContext extends SpaceWorkbenchTabState, SpaceViewRefs {
  editors: ReturnType<typeof createEditorSessions>;
  captureOverview(options?: { immediate?: boolean }): void;
  spaces: Ref<Space[]>;
  draftSpace: Ref<Space | undefined>;
  nodes: Ref<SpaceCanvasNode[]>;
  editSnapshot: Ref<SpaceEditSnapshot>;
  scenes: Ref<SpaceScene[]>;
  relations: Ref<SpaceRelation[]>;
  canvasViewState: Ref<CanvasViewport | null | undefined>;
  sessionRevision: Ref<string | undefined>;
  ready: Ref<boolean>;
  loading: Ref<boolean>;
  thumbnailDirty?: Ref<boolean>;
  history: SpaceHistoryState;
  runtime: {
    openGeneration: number;
    refreshGeneration?: number;
    pendingSpaceId?: string | undefined;
    failedSpaceId?: string | undefined;
    deferredRefreshTimer?: ReturnType<typeof setTimeout> | undefined;
    /** The sessions of open Spaces other than the active one, keyed by Space id. */
    retained: Map<string, RetainedSpaceSession>;
    /** Saved view state for inactive tabs restored lazily on startup until first opened. */
    deferredViews?: Map<string, SavedSpaceViewSession>;
  };
  navigationHistory: Ref<string[]>;
  navigationIndex: Ref<number>;
}

/**
 * What an open Space keeps while another Space is active: the content it last showed, its view
 * context and its undo history. Returning to it shows that content at once; it is then revalidated
 * in the background, because work may have published into the Space meanwhile. Released with the
 * Space's last tab.
 */
interface RetainedSpaceSession {
  content: SpaceSessionContent;
  view: SpaceViewSession;
  undoStack: readonly ReversibleSpaceChange[];
  redoStack: readonly ReversibleSpaceChange[];
}
