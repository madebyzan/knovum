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
  type WorkbenchTabSelectionMode,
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
  return enterWorkbenchTab(context, createSpaceCanvasTab(spaceId), { insertion: {} });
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
  return enterWorkbenchTab(context, createSpaceEditorTab(spaceId, kind, nodeId), { insertion: {} });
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
  return enterWorkbenchTab(context, createSpacePublishTab(spaceId, nodeIds, resolvedTitle), {
    insertion: {},
  });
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
  if (
    !(await enterWorkbenchTab(context, closed.tab, {
      insertion: { index: closed.index, onInserted: consume },
    }))
  ) {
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
  await enterWorkbenchTab(context, requireWorkbenchTab(context, tabId), { onActivated: markActivated });
}

interface TabInsertionOptions {
  index?: number;
  onInserted?: () => void;
}

export interface EnterWorkbenchTabOptions {
  readonly insertion?: TabInsertionOptions;
  readonly onActivated?: () => void;
  readonly selectionMode?: WorkbenchTabSelectionMode;
}

interface TabActivationPlan {
  readonly context: SpaceSessionContext;
  readonly tab: SpaceWorkbenchTab;
  readonly switchPlan: SpaceSessionSwitchPlan | undefined;
  readonly generation: number;
  readonly options: EnterWorkbenchTabOptions;
}

function needsEditorPreload({ tab, switchPlan, options }: TabActivationPlan): boolean {
  return Boolean(options.insertion && isSpaceEditorTab(tab) && switchPlan && !switchPlan.ready);
}

async function runTabSwitchPlan(plan: TabActivationPlan): Promise<boolean> {
  const { context, tab, switchPlan } = plan;
  if (needsEditorPreload(plan) && !(await switchPlan!.preload())) return false;
  if (!activateTargetTab(plan)) return false;
  if (switchPlan && !(await switchPlan.complete())) return false;
  if (switchPlan?.retained) scheduleBackgroundRevalidate(context, tab.spaceId);
  return true;
}

/**
 * Activates one tab unconditionally on Frame 0 so clicking a tab never waits for outgoing SQLite
 * writes, autosaves, or in-flight mutations. Uncached Spaces hydrate in place once loaded.
 */
export async function enterWorkbenchTab(
  context: SpaceSessionContext,
  tab: SpaceWorkbenchTab,
  options: EnterWorkbenchTabOptions = {},
): Promise<boolean> {
  const selectionMode = options.selectionMode ?? "focus-workbench";
  if (!options.insertion && context.activeTabId.value === tab.id) {
    if (context.runtime.pendingSpaceId !== tab.spaceId) cancelPendingSpaceOpen(context);
    selectWorkbenchTab(context, tab.id, selectionMode);
    options.onActivated?.();
    return true;
  }
  clearDeferredRefresh(context);
  const switchPlan =
    tab.spaceId !== context.activeSpaceId.value ? prepareSpaceSessionSwitch(context, tab.spaceId) : undefined;
  return runTabSwitchPlan({
    context,
    tab,
    switchPlan,
    generation: context.runtime.openGeneration,
    options,
  });
}

function activateTargetTab(plan: TabActivationPlan): boolean {
  const { context, tab, switchPlan, generation, options } = plan;
  const outgoingScope = context.activeSpaceId.value ? { spaceIds: [context.activeSpaceId.value] } : undefined;
  void flushSpaceSessionBackground(outgoingScope).catch((error: unknown) => {
    void logDesktopError(`Background Space session flush failed: ${formatErrorDiagnostic(error)}`).catch(
      () => {},
    );
  });
  if (generation !== context.runtime.openGeneration) return false;
  if (switchPlan && !switchPlan.commitSwitch()) return false;
  if (options.insertion) {
    if (isSpaceEditorTab(tab)) openEditorSession(context, tab);
    insertWorkbenchTab(context, tab, options.insertion.index);
    options.insertion.onInserted?.();
  }
  selectWorkbenchTab(context, tab.id, options.selectionMode ?? "focus-workbench");
  options.onActivated?.();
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
