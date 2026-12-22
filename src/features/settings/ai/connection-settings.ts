import {
  defaultPurposesOfModel,
  pruneFallbackChain,
  purposesWithoutCapability,
  routingDefaultsKey,
  routingSlotsUsingConnection,
  routingSlotsUsingModel,
  type RoutingSlotKey,
} from "../../../foundation/ai/ai-execution";
import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import type { AiModelSettings } from "../../../foundation/ai/schema/model-settings";
import { aiConnectionSecretKey } from "../../../foundation/ai/schema/models";
import { mutateAiSettings } from "../../../foundation/ai/settings-mutations";
import { deleteSecret, persistOptionalSecret } from "../../../foundation/secrets/secret-store";
import type { AiConnectionSettings } from "../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiModelDefinition } from "../../../shared/contracts/generated/ai/AiModelDefinition";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";

type AiConnectionSaveOutcome = { status: "saved" } | { status: "credential-failed"; cause: unknown };

function autoAssignDefaultTarget(
  draft: AiModelSettings,
  connectionId: string,
  models: readonly AiModelDefinition[],
) {
  if (draft.defaults.defaultTarget !== null) return;
  const candidate = models.find((model) => model.capabilities.includes("text-generation"));
  if (!candidate) return;
  draft.defaults.defaultTarget = { type: "model", connectionId, modelId: candidate.id };
}

function rebindRoutingSlots(
  draft: AiModelSettings,
  slots: readonly RoutingSlotKey[],
  replacement: TaskTarget | null,
) {
  for (const slot of slots) {
    draft.defaults[slot] = replacement ? { ...replacement } : null;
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
      autoAssignDefaultTarget(draft, connection.id, connection.models);
    } else {
      rebindRoutingSlots(draft, routingSlotsUsingConnection(draft.defaults, connection.id), null);
      pruneFallbackChain(
        draft.defaults,
        (target) => target.type === "model" && target.connectionId === connection.id,
      );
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
      pruneFallbackChain(
        draft.defaults,
        (target) => target.type === "model" && target.connectionId === connectionId,
      );
    }
  });
}

async function removeAiConnectionChange(
  connectionId: string,
  replacement: TaskTarget | null = null,
): Promise<void> {
  const store = useAiSettingsStore();
  const previousConnection = store.settings.connections.find(({ id }) => id === connectionId);
  if (!previousConnection) throw new Error("AI connection does not exist");

  await store.commit((draft) => {
    const index = draft.connections.findIndex(({ id }) => id === connectionId);
    if (index < 0) throw new Error("AI connection does not exist");
    rebindRoutingSlots(draft, routingSlotsUsingConnection(draft.defaults, connectionId), replacement);
    pruneFallbackChain(
      draft.defaults,
      (target) => target.type === "model" && target.connectionId === connectionId,
    );
    draft.connections.splice(index, 1);
  });

  try {
    await deleteSecret(aiConnectionSecretKey(connectionId));
  } catch (cause) {
    try {
      await store.commit((draft) => {
        draft.connections.push(previousConnection as AiConnectionSettings);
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

async function saveAiConnectionModelChange(connectionId: string, model: AiModelDefinition): Promise<void> {
  const store = useAiSettingsStore();
  await store.commit((draft) => {
    const connection = draft.connections.find(({ id }) => id === connectionId);
    if (!connection) throw new Error("AI connection does not exist");
    const index = connection.models.findIndex(({ id }) => id === model.id);
    if (index >= 0) connection.models[index] = model;
    else connection.models.push(model);
    if (connection.enabled) autoAssignDefaultTarget(draft, connectionId, [model]);
    const releasedFields = purposesWithoutCapability(
      defaultPurposesOfModel(draft.defaults, connectionId, model.id),
      model.capabilities,
    ).map(routingDefaultsKey);
    rebindRoutingSlots(draft, releasedFields, null);
  });
}

async function removeAiConnectionModelChange(
  connectionId: string,
  modelId: string,
  replacement: TaskTarget | null = null,
): Promise<void> {
  const store = useAiSettingsStore();
  await store.commit((draft) => {
    const connection = draft.connections.find(({ id }) => id === connectionId);
    if (!connection) throw new Error("AI connection does not exist");
    const index = connection.models.findIndex(({ id }) => id === modelId);
    if (index < 0) throw new Error("AI connection model does not exist");
    rebindRoutingSlots(draft, routingSlotsUsingModel(draft.defaults, connectionId, modelId), replacement);
    pruneFallbackChain(
      draft.defaults,
      (target) =>
        target.type === "model" && target.connectionId === connectionId && target.modelId === modelId,
    );
    connection.models.splice(index, 1);
  });
}

async function addAiConnectionModelsChange(
  connectionId: string,
  additions: readonly AiModelDefinition[],
): Promise<number> {
  if (!additions.length) return 0;
  const store = useAiSettingsStore();
  let addedCount = 0;
  await store.commit((draft) => {
    const connection = draft.connections.find(({ id }) => id === connectionId);
    if (!connection) throw new Error("AI connection does not exist");
    const existing = new Set(connection.models.map((item) => item.model));
    const inserted: AiModelDefinition[] = [];
    for (const candidate of additions) {
      if (existing.has(candidate.model)) continue;
      existing.add(candidate.model);
      connection.models.push(candidate);
      inserted.push(candidate);
    }
    addedCount = inserted.length;
    if (connection.enabled && inserted.length) autoAssignDefaultTarget(draft, connectionId, inserted);
  });
  return addedCount;
}

export function saveAiConnection(connection: AiConnectionSettings, secret: string | null | undefined) {
  return mutateAiSettings(() => saveAiConnectionChange(connection, secret));
}
export function setAiConnectionEnabled(connectionId: string, enabled: boolean) {
  return mutateAiSettings(() => setAiConnectionEnabledChange(connectionId, enabled));
}
export function removeAiConnection(connectionId: string, replacement: TaskTarget | null = null) {
  return mutateAiSettings(() => removeAiConnectionChange(connectionId, replacement));
}
export function saveAiConnectionModel(connectionId: string, model: AiModelDefinition) {
  return mutateAiSettings(() => saveAiConnectionModelChange(connectionId, model));
}
export function addAiConnectionModels(connectionId: string, models: readonly AiModelDefinition[]) {
  return mutateAiSettings(() => addAiConnectionModelsChange(connectionId, models));
}
export function removeAiConnectionModel(
  connectionId: string,
  modelId: string,
  replacement: TaskTarget | null = null,
) {
  return mutateAiSettings(() => removeAiConnectionModelChange(connectionId, modelId, replacement));
}
