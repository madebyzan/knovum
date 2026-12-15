import { error as logError } from "@tauri-apps/plugin-log";
import { toast } from "vue-sonner";

import { formatErrorDiagnostic, getErrorMessage } from "../../../foundation/errors/error-format";
import { ensureDraftSpace } from "./draft-space-actions";
import { recordWorkbenchNavigation } from "./navigation-history";
import { flushSpaceSessionPersistence, hasBlockingSessionParticipants } from "./session-participants";
import { createSessionSpace } from "./space-creation";
import { listSpaces } from "./space-operations";
import {
  cancelPendingSpaceOpen,
  prepareSpaceSessionSwitch,
  refreshSpace,
  requireAvailableSpace,
  type SpaceSessionSwitchPlan,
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
  let consumed = false;
  const consume = () => {
    if (consumed) return;
    consumed = true;
    takeClosedWorkbenchTab(context);
  };
  if (!(await enterWorkbenchTab(context, closed.tab, { index: closed.index, onInserted: consume }))) {
    return false;
  }
  recordWorkbenchNavigation(context, closed.tab.id);
  return true;
}

export async function navigateWorkbenchHistory(context: SpaceSessionContext, direction: -1 | 1) {
  const nextIndex = context.navigationIndex.value + direction;
  const tabId = context.navigationHistory.value[nextIndex];
  if (!tabId) return;
  let updatedIndex = false;
  const markActivated = () => {
    if (updatedIndex) return;
    updatedIndex = true;
    context.navigationIndex.value = nextIndex;
  };
  await enterWorkbenchTab(context, requireWorkbenchTab(context, tabId), undefined, markActivated);
}

interface TabInsertionOptions {
  index?: number;
  onInserted?: () => void;
}

/**
 * Activates one tab immediately on Frame 0 so clicking a tab never waits for SQLite I/O.
 *
 * - When no outgoing blocking content commit (unsaved image edit dialog, inline canvas note edit,
 *   editor autosave, or in-flight Space mutation) is active, the tab switches synchronously while
 *   outgoing persistence captures its outgoing state synchronously and settles in the background.
 * - Uncached Spaces activate immediately in their in-tab loading state and hydrate once loaded;
 *   the returned promise resolves once the target Space is hydrated (or `false` if superseded).
 */
export async function enterWorkbenchTab(
  context: SpaceSessionContext,
  tab: SpaceWorkbenchTab,
  insertion?: TabInsertionOptions,
  onActivated?: () => void,
): Promise<boolean> {
  if (!insertion && context.activeTabId.value === tab.id) {
    reselectActiveTab(context, tab);
    onActivated?.();
    return true;
  }
  const samePendingSpace = context.runtime.pendingSpaceId === tab.spaceId && context.loading.value;
  if (samePendingSpace) return false;
  const needsSession = tab.spaceId !== context.activeSpaceId.value;
  clearDeferredRefresh(context);
  const switchPlan = needsSession ? prepareSpaceSessionSwitch(context, tab.spaceId) : undefined;
  const generation = context.runtime.openGeneration;
  return executeWorkbenchTabSwitch({ context, tab, switchPlan, generation, insertion, onActivated });
}

async function executeWorkbenchTabSwitch(params: {
  context: SpaceSessionContext;
  tab: SpaceWorkbenchTab;
  switchPlan: SpaceSessionSwitchPlan | undefined;
  generation: number;
  insertion?: TabInsertionOptions | undefined;
  onActivated?: (() => void) | undefined;
}): Promise<boolean> {
  const { context, tab, switchPlan, generation, insertion, onActivated } = params;
  const deferredEditor = needsDeferredEditorInsert(tab, switchPlan, insertion);
  const activateParams: ActivateTabParams = deferredEditor
    ? { context, tab, switchPlan, generation, deferredEditor: true }
    : { context, tab, switchPlan, generation, deferredEditor: false, insertion, onActivated };
  if (!(await activateTargetTab(activateParams))) return false;
  if (switchPlan && !(await switchPlan.complete())) return false;
  if (deferredEditor) {
    finishDeferredEditorInsert(context, tab as SpaceEditorTab, insertion!);
    onActivated?.();
  }
  if (switchPlan?.retained) scheduleBackgroundRevalidate(context, tab.spaceId);
  return true;
}

function needsDeferredEditorInsert(
  tab: SpaceWorkbenchTab,
  switchPlan: SpaceSessionSwitchPlan | undefined,
  insertion: TabInsertionOptions | undefined,
): boolean {
  return Boolean(insertion && isSpaceEditorTab(tab) && switchPlan && !switchPlan.ready);
}

function reselectActiveTab(context: SpaceSessionContext, tab: SpaceWorkbenchTab) {
  if (context.runtime.pendingSpaceId !== tab.spaceId) cancelPendingSpaceOpen(context);
  selectWorkbenchTab(context, tab.id);
}

interface ActivateTabParams {
  context: SpaceSessionContext;
  tab: SpaceWorkbenchTab;
  switchPlan: SpaceSessionSwitchPlan | undefined;
  generation: number;
  deferredEditor: boolean;
  insertion?: TabInsertionOptions | undefined;
  onActivated?: (() => void) | undefined;
}

async function activateTargetTab(params: ActivateTabParams): Promise<boolean> {
  const { context, tab } = params;
  const outgoingScope = context.activeSpaceId.value ? { spaceIds: [context.activeSpaceId.value] } : undefined;
  const mustBlockOutgoing =
    context.history.pendingMutations > 0 || hasBlockingSessionParticipants(outgoingScope);
  if (!mustBlockOutgoing) {
    void flushSpaceSessionPersistence(outgoingScope).catch((error: unknown) =>
      logError(`Background Space session flush failed: ${formatErrorDiagnostic(error)}`),
    );
    context.captureOverview();
    return commitTabActivation(params);
  }
  context.pendingTabId.value = tab.id;
  try {
    return await transitionActiveSpaceSession(context, async () => commitTabActivation(params));
  } finally {
    if (context.pendingTabId.value === tab.id) context.pendingTabId.value = undefined;
  }
}

function finishDeferredEditorInsert(
  context: SpaceSessionContext,
  tab: SpaceEditorTab,
  insertion: TabInsertionOptions,
) {
  openEditorSession(context, tab);
  insertWorkbenchTab(context, tab, insertion.index);
  insertion.onInserted?.();
  selectWorkbenchTab(context, tab.id);
}

function commitTabActivation(params: ActivateTabParams): boolean {
  const { context, tab, switchPlan, generation, deferredEditor, insertion, onActivated } = params;
  if (generation !== context.runtime.openGeneration) return false;
  if (switchPlan && !switchPlan.commitSwitch()) return false;
  if (deferredEditor) return true;
  if (insertion) {
    if (isSpaceEditorTab(tab)) openEditorSession(context, tab);
    insertWorkbenchTab(context, tab, insertion.index);
    insertion.onInserted?.();
  }
  selectWorkbenchTab(context, tab.id);
  onActivated?.();
  return true;
}

function clearDeferredRefresh(context: SpaceSessionContext) {
  if (context.runtime.deferredRefreshTimer === undefined) return;
  clearTimeout(context.runtime.deferredRefreshTimer);
  context.runtime.deferredRefreshTimer = undefined;
}

function scheduleBackgroundRevalidate(context: SpaceSessionContext, targetSpaceId: string) {
  context.runtime.deferredRefreshTimer = setTimeout(() => {
    context.runtime.deferredRefreshTimer = undefined;
    if (context.activeSpaceId.value !== targetSpaceId) return;
    void refreshSpace(context).catch((error: unknown) => toast.error(getErrorMessage(error)));
  }, 250);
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
