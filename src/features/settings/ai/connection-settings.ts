import { cloneDeep } from "es-toolkit";

import {
  defaultPurposesOfModel,
  purposesUnsupportedByModel,
  resolveExecutionTarget,
  ROUTING_PURPOSES,
  routingDefaultsKey,
  routingPurposeForSlot,
  routingSlotsUsingConnection,
  routingSlotsUsingModel,
  type RoutingSlotKey,
} from "../../../foundation/ai/ai-execution";
import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import { modelSupportsPurpose } from "../../../foundation/ai/ai-target-collection";
import type { AiModelSettings } from "../../../foundation/ai/schema/model-settings";
import { aiConnectionSecretKey } from "../../../foundation/ai/schema/models";
import { mutateAiSettings } from "../../../foundation/ai/settings-mutations";
import { deleteSecret, persistOptionalSecret } from "../../../foundation/secrets/secret-store";
import type { AiConnectionSettings } from "../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiModelDefinition } from "../../../shared/contracts/generated/ai/AiModelDefinition";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";

type AiConnectionSaveOutcome = { status: "saved" } | { status: "credential-failed"; cause: unknown };

export type CascadeSlotReplacement = TaskTarget | null | Partial<Record<RoutingSlotKey, TaskTarget | null>>;

function autoAssignCompatibleSlots(
  draft: AiModelSettings,
  connectionId: string,
  models: readonly AiModelDefinition[],
) {
  for (const purpose of ROUTING_PURPOSES) {
    const slot = routingDefaultsKey(purpose);
    if (draft.defaults[slot] !== null) continue;
    const candidate = models.find((model) => modelSupportsPurpose(model, purpose));
    if (candidate) {
      draft.defaults[slot] = { type: "model", connectionId, modelId: candidate.id };
    }
  }
}

function isTaskTarget(value: CascadeSlotReplacement): value is TaskTarget {
  return value !== null && typeof value === "object" && "type" in value;
}

function resolveSlotReplacement(
  replacement: CascadeSlotReplacement,
  slot: RoutingSlotKey,
): TaskTarget | null {
  if (replacement === null) return null;
  if (isTaskTarget(replacement)) return replacement;
  return replacement[slot] ?? null;
}

function rebindRoutingSlots(
  draft: AiModelSettings,
  slots: readonly RoutingSlotKey[],
  replacement: CascadeSlotReplacement,
) {
  for (const slot of slots) {
    const next = resolveSlotReplacement(replacement, slot);
    if (!next) {
      draft.defaults[slot] = null;
      continue;
    }
    const purpose = routingPurposeForSlot(slot);
    if (!resolveExecutionTarget(draft, purpose, next)) {
      throw new Error(`Replacement target is not compatible with routing slot '${slot}'`);
    }
    draft.defaults[slot] = { ...next };
  }
}

async function saveAiConnectionChange(
  connection: AiConnectionSettings,
  secret: string | null | undefined,
): Promise<AiConnectionSaveOutcome> {
  const store = useAiSettingsStore();
  await store.commit((draft) => {
    const index = draft.connections.findIndex(({ id }) => id === connection.id);
    if (index >= 0) draft.connections[index] = connection;
    else draft.connections.push(connection);
    if (connection.enabled) {
      autoAssignCompatibleSlots(draft, connection.id, connection.models);
    } else {
      rebindRoutingSlots(draft, routingSlotsUsingConnection(draft.defaults, connection.id), null);
    }
  });
  try {
    const key = aiConnectionSecretKey(connection.id);
    if (secret === null) await deleteSecret(key);
    else if (secret !== undefined) await persistOptionalSecret(key, secret);
    return { status: "saved" };
  } catch (cause) {
    return { status: "credential-failed", cause };
  }
}

async function setAiConnectionEnabledChange(connectionId: string, enabled: boolean): Promise<void> {
  const store = useAiSettingsStore();
  await store.commit((draft) => {
    const connection = draft.connections.find(({ id }) => id === connectionId);
    if (!connection) throw new Error("AI connection does not exist");
    connection.enabled = enabled;
    if (!enabled) {
      rebindRoutingSlots(draft, routingSlotsUsingConnection(draft.defaults, connectionId), null);
    }
  });
}

async function removeAiConnectionChange(
  connectionId: string,
  replacement: CascadeSlotReplacement = null,
): Promise<void> {
  const store = useAiSettingsStore();
  if (!store.settings.connections.some(({ id }) => id === connectionId)) {
    throw new Error("AI connection does not exist");
  }

  let previousIndex = -1;
  let previousConnection: AiConnectionSettings | undefined;
  let previousDefaults: AiModelSettings["defaults"] | undefined;

  await store.commit((draft) => {
    const index = draft.connections.findIndex(({ id }) => id === connectionId);
    if (index < 0) throw new Error("AI connection does not exist");
    previousIndex = index;
    previousConnection = cloneDeep(draft.connections[index]!);
    previousDefaults = cloneDeep(draft.defaults);
    const affectedSlots = routingSlotsUsingConnection(draft.defaults, connectionId);
    draft.connections.splice(index, 1);
    rebindRoutingSlots(draft, affectedSlots, replacement);
  });

  try {
    await deleteSecret(aiConnectionSecretKey(connectionId));
  } catch (cause) {
    try {
      await store.commit((draft) => {
        if (previousConnection && !draft.connections.some(({ id }) => id === connectionId)) {
          const insertAt = Math.min(Math.max(previousIndex, 0), draft.connections.length);
          draft.connections.splice(insertAt, 0, cloneDeep(previousConnection));
        }
        if (previousDefaults) {
          draft.defaults = cloneDeep(previousDefaults);
        }
      });
    } catch (rollbackError) {
      throw new AggregateError(
        [cause, rollbackError],
        "Deleting the connection credential and restoring its configuration both failed",
        { cause },
      );
    }
    throw cause;
  }
}

export type ModelSyncChanges = {
  additions: readonly AiModelDefinition[];
  updates?: readonly AiModelDefinition[];
};

function releaseUnsupportedModelSlots(
  draft: AiModelSettings,
  connectionId: string,
  model: AiModelDefinition,
) {
  const releasedFields = purposesUnsupportedByModel(
    defaultPurposesOfModel(draft.defaults, connectionId, model.id),
    model,
  ).map(routingDefaultsKey);
  rebindRoutingSlots(draft, releasedFields, null);
}

async function saveAiConnectionModelChange(connectionId: string, model: AiModelDefinition): Promise<void> {
  const store = useAiSettingsStore();
  await store.commit((draft) => {
    const connection = draft.connections.find(({ id }) => id === connectionId);
    if (!connection) throw new Error("AI connection does not exist");
    const index = connection.models.findIndex(({ id }) => id === model.id);
    if (index >= 0) connection.models[index] = model;
    else connection.models.push(model);
    if (connection.enabled) autoAssignCompatibleSlots(draft, connectionId, [model]);
    releaseUnsupportedModelSlots(draft, connectionId, model);
  });
}

async function removeAiConnectionModelChange(
  connectionId: string,
  modelId: string,
  replacement: CascadeSlotReplacement = null,
): Promise<void> {
  const store = useAiSettingsStore();
  await store.commit((draft) => {
    const connection = draft.connections.find(({ id }) => id === connectionId);
    if (!connection) throw new Error("AI connection does not exist");
    const index = connection.models.findIndex(({ id }) => id === modelId);
    if (index < 0) throw new Error("AI connection model does not exist");
    const affectedSlots = routingSlotsUsingModel(draft.defaults, connectionId, modelId);
    connection.models.splice(index, 1);
    rebindRoutingSlots(draft, affectedSlots, replacement);
  });
}

async function syncAiConnectionModelsChange(connectionId: string, changes: ModelSyncChanges) {
  const updates = changes.updates ?? [];
  if (!changes.additions.length && !updates.length) return { addedCount: 0, updatedCount: 0 };
  const store = useAiSettingsStore();
  let addedCount = 0;
  let updatedCount = 0;
  await store.commit((draft) => {
    const connection = draft.connections.find(({ id }) => id === connectionId);
    if (!connection) throw new Error("AI connection does not exist");
    const updatedById = new Map(updates.map((model) => [model.id, model]));
    for (let index = 0; index < connection.models.length; index++) {
      const next = updatedById.get(connection.models[index]!.id);
      if (!next) continue;
      connection.models[index] = next;
      updatedCount++;
      releaseUnsupportedModelSlots(draft, connectionId, next);
    }
    const existing = new Set(connection.models.map((item) => item.model));
    for (const candidate of changes.additions) {
      if (existing.has(candidate.model)) continue;
      existing.add(candidate.model);
      connection.models.push(candidate);
      addedCount++;
    }
    if (connection.enabled && (addedCount > 0 || updatedCount > 0)) {
      autoAssignCompatibleSlots(draft, connectionId, connection.models);
    }
  });
  return { addedCount, updatedCount };
}

export function saveAiConnection(connection: AiConnectionSettings, secret: string | null | undefined) {
  return mutateAiSettings(() => saveAiConnectionChange(connection, secret));
}
export function setAiConnectionEnabled(connectionId: string, enabled: boolean) {
  return mutateAiSettings(() => setAiConnectionEnabledChange(connectionId, enabled));
}
export function removeAiConnection(connectionId: string, replacement: CascadeSlotReplacement = null) {
  return mutateAiSettings(() => removeAiConnectionChange(connectionId, replacement));
}
export function saveAiConnectionModel(connectionId: string, model: AiModelDefinition) {
  return mutateAiSettings(() => saveAiConnectionModelChange(connectionId, model));
}
export function addAiConnectionModels(connectionId: string, additions: readonly AiModelDefinition[]) {
  return mutateAiSettings(
    async () => (await syncAiConnectionModelsChange(connectionId, { additions })).addedCount,
  );
}
export function syncAiConnectionModels(connectionId: string, changes: ModelSyncChanges) {
  return mutateAiSettings(() => syncAiConnectionModelsChange(connectionId, changes));
}
export function removeAiConnectionModel(
  connectionId: string,
  modelId: string,
  replacement: CascadeSlotReplacement = null,
) {
  return mutateAiSettings(() => removeAiConnectionModelChange(connectionId, modelId, replacement));
}
