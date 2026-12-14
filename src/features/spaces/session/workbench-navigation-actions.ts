import { nextTick } from "vue";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { ensureDraftSpace } from "./draft-space-actions";
import { recordWorkbenchNavigation } from "./navigation-history";
import { createSessionSpace } from "./space-creation";
import { listSpaces } from "./space-operations";
import {
  cancelPendingSpaceOpen,
  refreshSpace,
  requireAvailableSpace,
  startSpaceSessionLoad,
} from "./space-session-actions";
import type { SpaceSessionContext } from "./space-session-context";
import { syncInboxTitle } from "./space-title-actions";
import { transitionActiveSpaceSession } from "./space-transition";
import { restoreWorkbench } from "./workbench-restore-actions";
import {
  createSpaceCanvasTab,
  createSpaceEditorTab,
  findEditorTab,
  findSpaceCanvasTab,
  isSpaceEditorTab,
  type SpaceEditorTab,
  type SpaceWorkbenchTab,
} from "./workbench-tab";
import {
  insertWorkbenchTab,
  requireWorkbenchTab,
  selectWorkbenchTab,
  takeClosedWorkbenchTab,
} from "./workbench-tab-state";

/**
 * Resolves to whether this was the first launch of this library. The Inbox is created exactly once
 * and can never be removed, so its absence is that fact, with no separate record to fall out of step.
 */
export async function initializeSpaces(
  context: SpaceSessionContext,
  inboxTitle: string,
  restorePreviousWorkspace = true,
) {
  if (context.ready.value) return false;
  context.spaces.value = await listSpaces();
  const existing = context.spaces.value.find((space) => space.kind === "inbox");
  const inbox = existing ?? (await createSessionSpace(context, inboxTitle, "inbox"));
  await syncInboxTitle(context, inboxTitle);
  await restoreWorkbench(context, inbox, restorePreviousWorkspace);
  context.ready.value = true;
  return !existing;
}

export async function createSpace(context: SpaceSessionContext, title: string) {
  await openSpace(context, ensureDraftSpace(context, title).id);
}

/** Focuses the canvas tab of a Space, opening one right of the active tab when it has none. */
export async function openSpace(context: SpaceSessionContext, spaceId: string) {
  const existing = findSpaceCanvasTab(context.tabs.value, spaceId);
  if (existing) return activateWorkbenchTab(context, existing.id);
  requireAvailableSpace(context, spaceId);
  return enterWorkbenchTab(context, createSpaceCanvasTab(spaceId), {});
}

export async function openSpaceCanvas(context: SpaceSessionContext) {
  return openSpace(context, requireActiveSpaceId(context));
}

export async function openEditorTab(
  context: SpaceSessionContext,
  kind: SpaceEditorTab["kind"],
  nodeId: string,
) {
  const spaceId = requireActiveSpaceId(context);
  const existing = findEditorTab(context.tabs.value, { spaceId, kind, nodeId });
  if (existing) return activateWorkbenchTab(context, existing.id);
  return enterWorkbenchTab(context, createSpaceEditorTab(spaceId, kind, nodeId), {});
}

export async function activateWorkbenchTab(context: SpaceSessionContext, tabId: string) {
  const tab = requireWorkbenchTab(context, tabId);
  if (!(await enterWorkbenchTab(context, tab))) return false;
  recordWorkbenchNavigation(context, tab.id);
  return true;
}

export async function reopenClosedWorkbenchTab(context: SpaceSessionContext) {
  const closed = context.closedTabs.value[0];
  if (!closed) return false;
  requireAvailableSpace(context, closed.tab.spaceId);
  if (!(await enterWorkbenchTab(context, closed.tab, { index: closed.index }))) return false;
  takeClosedWorkbenchTab(context);
  recordWorkbenchNavigation(context, closed.tab.id);
  return true;
}

export async function navigateWorkbenchHistory(context: SpaceSessionContext, direction: -1 | 1) {
  const nextIndex = context.navigationIndex.value + direction;
  const tabId = context.navigationHistory.value[nextIndex];
  if (!tabId) return;
  if (!(await enterWorkbenchTab(context, requireWorkbenchTab(context, tabId)))) return;
  context.navigationIndex.value = nextIndex;
}

/**
 * Activates one tab, loading its Space session first when the tab belongs to another Space.
 * Passing an insertion adds the tab to the strip as part of the same transition; omitting it
 * activates a tab that is already open without recording navigation.
 */
export async function enterWorkbenchTab(
  context: SpaceSessionContext,
  tab: SpaceWorkbenchTab,
  insertion?: { index?: number },
) {
  if (!insertion && context.activeTabId.value === tab.id) {
    cancelPendingSpaceOpen(context);
    selectWorkbenchTab(context, tab.id);
    return true;
  }
  const needsSession = tab.spaceId !== context.activeSpaceId.value;
  if (needsSession && context.runtime.pendingSpaceId === tab.spaceId) return false;
  if (context.runtime.deferredRefreshTimer !== undefined) {
    clearTimeout(context.runtime.deferredRefreshTimer);
    context.runtime.deferredRefreshTimer = undefined;
  }
  context.pendingTabId.value = tab.id;
  const load = needsSession ? startSpaceSessionLoad(context, tab.spaceId) : undefined;
  let retained = false;
  let entered = false;
  try {
    entered = await transitionActiveSpaceSession(context, async () => {
      if (load) {
        const session = await load.complete();
        if (!session) return false;
        session.apply();
        retained = session.retained;
      }
      if (insertion) {
        if (isSpaceEditorTab(tab)) openEditorSession(context, tab);
        insertWorkbenchTab(context, tab, insertion.index);
      }
      selectWorkbenchTab(context, tab.id);
      await nextTick();
      return true;
    });
  } finally {
    if (context.pendingTabId.value === tab.id) context.pendingTabId.value = undefined;
  }
  // A retained session is shown at once; revalidate in the background after the switch paint settles.
  if (retained && entered) {
    const targetSpaceId = tab.spaceId;
    context.runtime.deferredRefreshTimer = setTimeout(() => {
      context.runtime.deferredRefreshTimer = undefined;
      if (context.activeSpaceId.value !== targetSpaceId) return;
      void refreshSpace(context).catch((error: unknown) => toast.error(getErrorMessage(error)));
    }, 250);
  }
  return entered;
}

function openEditorSession(context: SpaceSessionContext, tab: SpaceEditorTab) {
  const node = context.nodes.value.find(({ id }) => id === tab.nodeId);
  if (!node) throw new Error("Editor content is unavailable");
  context.editors.open(tab, node);
}

function requireActiveSpaceId(context: SpaceSessionContext) {
  const spaceId = context.activeSpaceId.value;
  if (!spaceId) throw new Error("Space requires an active space");
  return spaceId;
}
