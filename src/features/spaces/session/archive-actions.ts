import { cleanupDeletedSpaceAssets } from "../assets/asset-operations";
import {
  deleteSpaceCredentials,
  loadSpaceCredential,
  saveSpaceCredential,
} from "../credentials/credential-storage";
import { refreshEnrichmentJobs } from "../enrichment/enrichment-jobs-query";
import type { SpaceCredential } from "../model/schema/credential";
import { editorTabsForSpace } from "./editor-tab-lifecycle";
import { prepareEditorSessionClose } from "./session-participants";
import {
  archiveSpace as persistSpaceArchive,
  deleteSpacePermanently,
  listCredentialNodeIds,
  unarchiveSpace as persistSpaceUnarchive,
} from "./space-operations";
import type { SpaceSessionContext } from "./space-session-context";
import { discardSpaceTabs } from "./workbench-close-actions";
import { enterWorkbenchTab } from "./workbench-navigation-actions";
import { createSpaceCanvasTab, findSpaceCanvasTab, successorTabId } from "./workbench-tab";
import { requireWorkbenchTab } from "./workbench-tab-state";

export async function archiveSpace(context: SpaceSessionContext, spaceId: string) {
  const space = editableSpace(context, spaceId);
  if (!space) return;
  const finalizeClose = await prepareEditorSessionClose({
    tabIds: editorTabsForSpace(context, spaceId).map(({ id }) => id),
  });
  await leaveUnavailableSpace(context, spaceId);
  const archivedAt = Date.now();
  await persistSpaceArchive(spaceId);
  Object.assign(space, { archivedAt, updatedAt: archivedAt });
  void refreshEnrichmentJobs();
  finalizeClose();
  await discardSpaceTabs(context, spaceId);
}

export async function unarchiveSpace(context: SpaceSessionContext, spaceId: string) {
  const space = editableSpace(context, spaceId);
  if (!space) return;
  await persistSpaceUnarchive(spaceId);
  Object.assign(space, { archivedAt: null, updatedAt: Date.now() });
  void refreshEnrichmentJobs();
}

export async function permanentlyDeleteSpace(context: SpaceSessionContext, spaceId: string) {
  const space = editableSpace(context, spaceId);
  if (!space?.archivedAt) return;
  const credentialIds = await listCredentialNodeIds(spaceId);
  const credentialBackups = await Promise.all(
    credentialIds.map(async (nodeId) => [nodeId, await loadSpaceCredential(nodeId)] as const),
  );
  try {
    await deleteSpaceCredentials(credentialIds);
  } catch (error) {
    return throwAfterCredentialRestore(error, credentialBackups);
  }
  let paths: string[];
  try {
    paths = await deleteSpacePermanently(spaceId);
  } catch (error) {
    return throwAfterCredentialRestore(error, credentialBackups);
  }
  context.spaces.value = context.spaces.value.filter((candidate) => candidate.id !== spaceId);
  void refreshEnrichmentJobs();
  await discardSpaceTabs(context, spaceId);
  await cleanupDeletedSpaceAssets(paths);
}

function editableSpace(context: SpaceSessionContext, spaceId: string) {
  const space = context.spaces.value.find((candidate) => candidate.id === spaceId);
  return space?.kind === "space" ? space : undefined;
}

async function leaveUnavailableSpace(context: SpaceSessionContext, spaceId: string) {
  if (context.activeSpaceId.value !== spaceId) return;
  const closingIds = new Set(context.tabs.value.filter((tab) => tab.spaceId === spaceId).map(({ id }) => id));
  const nextTabId = successorTabId(context.tabs.value, closingIds, context.activeTabId.value);
  if (nextTabId) {
    await enterWorkbenchTab(context, requireWorkbenchTab(context, nextTabId), {
      selectionMode: "preserve-destination",
    });
    return;
  }
  const inbox = context.spaces.value.find((candidate) => candidate.kind === "inbox");
  if (!inbox) return;
  const existingInboxTab = findSpaceCanvasTab(context.tabs.value, inbox.id);
  if (existingInboxTab) {
    await enterWorkbenchTab(context, existingInboxTab, {
      selectionMode: "preserve-destination",
    });
    return;
  }
  await enterWorkbenchTab(context, createSpaceCanvasTab(inbox.id), {
    insertion: {},
    selectionMode: "preserve-destination",
  });
}

type CredentialBackup = readonly [nodeId: string, credential: SpaceCredential | undefined];

async function restoreCredentials(backups: readonly CredentialBackup[]) {
  await Promise.all(
    backups.map(([nodeId, credential]) =>
      credential ? saveSpaceCredential(nodeId, credential) : Promise.resolve(),
    ),
  );
}

async function throwAfterCredentialRestore(
  error: unknown,
  backups: readonly CredentialBackup[],
): Promise<never> {
  try {
    await restoreCredentials(backups);
  } catch (rollbackError) {
    throw new AggregateError(
      [error, rollbackError],
      "Space deletion failed and credentials could not be restored",
      {
        cause: error,
      },
    );
  }
  throw error;
}
