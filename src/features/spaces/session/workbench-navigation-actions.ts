import { logDesktopError } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../../../foundation/errors/error-format";
import { toast } from "../../../shared/ui/toast";
import { ensureDraftSpace } from "./draft-space-actions";
import { recordWorkbenchNavigation } from "./navigation-history";
import { flushSpaceSessionBackground } from "./session-participants";
import { refreshSpace } from "./space-cache-reconciliation";
import { createSessionSpace } from "./space-creation";
import { listSpaces } from "./space-operations";
import {
  cancelPendingSpaceOpen,
  prepareSpaceSessionSwitch,
  requireAvailableSpace,
  type SpaceSessionSwitchPlan,
} from "./space-session-actions";
import type { SpaceSessionContext } from "./space-session-context";
import { syncInboxTitle } from "./space-title-actions";
import { restoreWorkbench } from "./workbench-restore-actions";
import {
  createSpaceCanvasTab,
  createSpaceEditorTab,
  createSpacePublishTab,
  findEditorTab,
  findPublishTab,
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

export async function openPublishTab(
  context: SpaceSessionContext,
  spaceId: string,
  nodeIds: readonly string[],
  title?: string,
) {
  if (nodeIds.length === 0) return false;
  const existing = findPublishTab(context.tabs.value, spaceId, nodeIds);
  if (existing) return activateWorkbenchTab(context, existing.id);
  requireAvailableSpace(context, spaceId);
  const resolvedTitle =
    title?.trim() ||
    (spaceId === context.activeSpaceId.value
      ? nodeIds
          .map((id) => context.nodes.value.find((node) => node.id === id)?.data.title.trim())
          .find((candidate): candidate is string => Boolean(candidate))
      : undefined);
  return enterWorkbenchTab(context, createSpacePublishTab(spaceId, nodeIds, resolvedTitle), {});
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
 * Activates one tab unconditionally on Frame 0 so clicking a tab never waits for outgoing SQLite
 * writes, autosaves, or in-flight mutations.
 *
 * - Outgoing non-interactive participants (camera viewport, reader state, drafts, inline notes,
 *   and dirty editor autosaves) capture their outgoing context synchronously and settle in the
 *   background after the tab switches.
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
  if (needsDeferredEditorInsert(tab, switchPlan, insertion)) {
    if (!(await switchPlan!.preload())) return false;
  }
  const activateParams: ActivateTabParams = { context, tab, switchPlan, generation, insertion, onActivated };
  if (!activateTargetTab(activateParams)) return false;
  if (switchPlan && !(await switchPlan.complete())) return false;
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
  insertion?: TabInsertionOptions | undefined;
  onActivated?: (() => void) | undefined;
}

function activateTargetTab(params: ActivateTabParams): boolean {
  const { context } = params;
  const outgoingScope = context.activeSpaceId.value ? { spaceIds: [context.activeSpaceId.value] } : undefined;
  void flushSpaceSessionBackground(outgoingScope).catch((error: unknown) => {
    void logDesktopError(`Background Space session flush failed: ${formatErrorDiagnostic(error)}`).catch(
      () => {},
    );
  });
  return commitTabActivation(params);
}

function commitTabActivation(params: ActivateTabParams): boolean {
  const { context, tab, switchPlan, generation, insertion, onActivated } = params;
  if (generation !== context.runtime.openGeneration) return false;
  if (switchPlan && !switchPlan.commitSwitch()) return false;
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
