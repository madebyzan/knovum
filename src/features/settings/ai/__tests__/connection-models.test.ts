import { beforeEach, expect, it, vi } from "vitest";

import {
  DEFAULT_AI_MODEL_SETTINGS,
  type AiModelSettings,
} from "../../../../foundation/ai/schema/model-settings";
import type { AiModelDefinition } from "../../../../shared/contracts/generated/ai/AiModelDefinition";
import { removeAiConnectionModel, saveAiConnectionModel } from "../connection-settings";

const state = vi.hoisted(() => ({
  settings: undefined as unknown as AiModelSettings,
  commitImpl: vi.fn<(mutator: (draft: AiModelSettings) => void) => Promise<void>>(),
  commit: async (mutator: (draft: AiModelSettings) => void) => state.commitImpl(mutator),
}));
vi.mock("../../../../foundation/ai/ai-settings-store", () => ({ useAiSettingsStore: () => state }));
vi.mock("../../../../foundation/secrets/secret-store", () => ({
  deleteSecret: vi.fn<() => Promise<void>>(),
  persistOptionalSecret: vi.fn<() => Promise<void>>(),
}));

function applyCommit(mutator: (draft: AiModelSettings) => void) {
  const next = structuredClone(state.settings);
  mutator(next);
  state.settings = next;
  return Promise.resolve();
}

const model: AiModelDefinition = {
  id: "model",
  model: "remote",
  name: "Model",
  capabilities: ["text-generation", "tool-calling"],
};

beforeEach(() => {
  vi.resetAllMocks();
  state.settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  state.settings.connections = [
    {
      id: "connection",
      name: "Provider",
      provider: "openai",
      baseUrl: "https://api.openai.com",
      enabled: true,
      models: [structuredClone(model)],
    },
  ];
  state.commitImpl.mockImplementation(applyCommit);
});

it("persists a model edit, auto-assigns defaultTarget when unset, and preserves state on failure", async () => {
  await saveAiConnectionModel("connection", { ...model, name: "Edited" });
  expect(state.settings.defaults.defaultTarget).toEqual({
    type: "model",
    connectionId: "connection",
    modelId: "model",
  });
  const failure = new Error("persistence failed");
  state.commitImpl.mockRejectedValueOnce(failure);
  await expect(saveAiConnectionModel("connection", { ...model, name: "Failed" })).rejects.toBe(failure);
  expect(state.settings.connections[0]?.models[0]?.name).toBe("Edited");
});

it("releases a task default the edited model can no longer serve", async () => {
  const imageTarget = { type: "model" as const, connectionId: "connection", modelId: "model" };
  state.settings.defaults.imageGeneration = { ...imageTarget };

  await saveAiConnectionModel("connection", { ...model, capabilities: ["text-generation"] });
  expect(state.settings.defaults.imageGeneration).toBeNull();
});

it("atomically rebinds impacted routing slots before deleting a model", async () => {
  const backup: AiModelDefinition = {
    id: "backup",
    model: "backup-model",
    name: "Backup",
    capabilities: ["text-generation", "tool-calling"],
  };
  state.settings.connections[0]!.models.push(backup);
  state.settings.defaults.defaultTarget = { type: "model", connectionId: "connection", modelId: "model" };
  state.settings.defaults.writing = { type: "model", connectionId: "connection", modelId: "model" };

  await removeAiConnectionModel("connection", "model", {
    type: "model",
    connectionId: "connection",
    modelId: "backup",
  });
  expect(state.settings.connections[0]?.models.map((item) => item.id)).toEqual(["backup"]);
  expect(state.settings.defaults.defaultTarget).toEqual({
    type: "model",
    connectionId: "connection",
    modelId: "backup",
  });
  expect(state.settings.defaults.writing).toEqual({
    type: "model",
    connectionId: "connection",
    modelId: "backup",
  });
});
