import { beforeEach, expect, it, vi } from "vitest";

import type { AiConnectionSettings } from "../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiModelDefinition } from "../../../../shared/contracts/generated/ai/AiModelDefinition";
import { removeAiConnectionModel, saveAiConnectionModel } from "../connection-settings";

const state = vi.hoisted(() => ({
  settings: {
    connections: [] as AiConnectionSettings[],
    defaults: {
      defaultTarget: null as unknown,
      writing: null as unknown,
      agent: null as unknown,
      visualUnderstanding: null as unknown,
      translation: null as unknown,
      imageGeneration: null as unknown,
      videoGeneration: null as unknown,
    },
  },
  flush: vi.fn<() => Promise<void>>(),
}));
vi.mock("../../../../foundation/ai/ai-settings-store", () => ({ useAiSettingsStore: () => state }));
vi.mock("../../../../foundation/secrets/secret-store", () => ({
  deleteSecret: vi.fn<() => Promise<void>>(),
  persistOptionalSecret: vi.fn<() => Promise<void>>(),
}));
const model: AiModelDefinition = {
  id: "model",
  model: "remote",
  name: "Model",
  capabilities: ["text-generation"],
  builtinAgent: false,
};
beforeEach(() => {
  vi.resetAllMocks();
  state.settings.connections = [
    {
      id: "connection",
      name: "Provider",
      provider: "openai",
      baseUrl: "https://api.openai.com",
      models: [structuredClone(model)],
    },
  ];
  state.settings.defaults.defaultTarget = null;
  state.settings.defaults.imageGeneration = null;
  state.settings.defaults.videoGeneration = null;
  state.flush.mockResolvedValue(undefined);
});

it("persists a model edit, auto-assigns defaultTarget when unset, and restores on failure", async () => {
  await saveAiConnectionModel("connection", { ...model, name: "Edited" });
  expect(state.settings.defaults.defaultTarget).toEqual({
    type: "model",
    connectionId: "connection",
    modelId: "model",
  });
  const failure = new Error("persistence failed");
  state.flush.mockRejectedValueOnce(failure);
  await expect(saveAiConnectionModel("connection", { ...model, name: "Failed" })).rejects.toBe(failure);
  expect(state.settings.connections[0]?.models[0]?.name).toBe("Edited");
});

it("releases a task default the edited model can no longer serve, restoring it on failure", async () => {
  const imageTarget = { type: "model", connectionId: "connection", modelId: "model" };
  state.settings.defaults.imageGeneration = { ...imageTarget };

  await saveAiConnectionModel("connection", { ...model, capabilities: ["text-generation"] });
  expect(state.settings.defaults.imageGeneration).toBeNull();

  state.settings.defaults.imageGeneration = { ...imageTarget };
  state.flush.mockRejectedValueOnce(new Error("persistence failed"));
  await expect(
    saveAiConnectionModel("connection", { ...model, capabilities: ["text-generation"] }),
  ).rejects.toThrow("persistence failed");
  expect(state.settings.defaults.imageGeneration).toEqual(imageTarget);
});

it("restores a deleted model on failure and allows a later successful removal", async () => {
  state.flush.mockRejectedValueOnce(new Error("persistence failed"));
  await expect(removeAiConnectionModel("connection", model.id)).rejects.toThrow("persistence failed");
  expect(state.settings.connections[0]?.models).toHaveLength(1);
  await removeAiConnectionModel("connection", model.id);
  expect(state.settings.connections[0]?.models).toHaveLength(0);
});
