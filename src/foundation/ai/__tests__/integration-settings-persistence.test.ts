import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useAiSettingsStore } from "../ai-settings-store";
import {
  AI_SETTINGS_SCHEMA_VERSION,
  loadAiModelSettings,
  resetAiModelSettings,
  saveAiModelSettings,
} from "../integration-settings";
import { createDefaultExternalAgentSettings } from "../schema/external-agents";
import { aiModelSettingsSchema, DEFAULT_AI_MODEL_SETTINGS } from "../schema/model-settings";

const boundary = vi.hoisted(() => ({
  get: vi.fn<(key: string) => Promise<unknown>>(),
  set: vi.fn<(key: string, value: unknown) => Promise<void>>().mockResolvedValue(undefined),
  save: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  invoke: vi
    .fn<(command: string, payload: Record<string, unknown>) => Promise<void>>()
    .mockResolvedValue(undefined),
}));

vi.mock("../../desktop/key-value-store", () => ({
  createDesktopStore: () =>
    new (class {
      get = boundary.get;
      set = boundary.set;
      save = boundary.save;
    })(),
}));
vi.mock("../../ipc/invoke-command", () => ({ invokeCommand: boundary.invoke }));

beforeEach(() => {
  vi.clearAllMocks();
  setActivePinia(createPinia());
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("canonicalizes each save once before persisting", async () => {
  const aiParse = vi.spyOn(aiModelSettingsSchema, "parse");

  await saveAiModelSettings(structuredClone(DEFAULT_AI_MODEL_SETTINGS));

  expect(aiParse).toHaveBeenCalledOnce();
  expect(boundary.set).toHaveBeenCalledOnce();
});

it("continues queued writes and reads after a store write fails", async () => {
  const cause = new Error("Store unavailable");
  boundary.save.mockRejectedValueOnce(cause);
  boundary.get.mockResolvedValueOnce({
    schemaVersion: AI_SETTINGS_SCHEMA_VERSION,
    value: DEFAULT_AI_MODEL_SETTINGS,
  });

  const failedWrite = resetAiModelSettings();
  const restoredWrite = resetAiModelSettings();
  const read = loadAiModelSettings();

  await expect(failedWrite).rejects.toBe(cause);
  await expect(restoredWrite).resolves.toBeUndefined();
  await expect(read).resolves.toEqual(DEFAULT_AI_MODEL_SETTINGS);
  expect(boundary.save).toHaveBeenCalledTimes(2);
  expect(boundary.save.mock.invocationCallOrder[1]).toBeLessThan(boundary.get.mock.invocationCallOrder[0]!);
});

it("loads v2 routing preferences and commits updates atomically with validation", async () => {
  const codex = createDefaultExternalAgentSettings("codex", true);
  const stored = {
    schemaVersion: AI_SETTINGS_SCHEMA_VERSION,
    value: {
      connections: [],
      desktopAgents: [codex],
      defaults: { agent: { type: "agent", runtimeKind: "codex" } },
    },
  };
  boundary.get.mockResolvedValue(structuredClone(stored));
  const store = useAiSettingsStore();

  await store.ensureLoaded();

  expect(boundary.get).toHaveBeenCalledWith("ai.models");
  expect(store.ready).toBe(true);
  expect(store.loadError).toBeUndefined();
  expect(store.settings.desktopAgents).toEqual([codex]);
  expect(store.settings.defaults.agent).toEqual(stored.value.defaults.agent);
  expect(store.settings.defaults.defaultTarget).toBeNull();
  expect(boundary.set).not.toHaveBeenCalled();

  await store.commit((draft) => {
    draft.defaults.defaultTarget = { type: "agent", runtimeKind: "codex" };
  });

  const canonical = {
    connections: [],
    desktopAgents: [codex],
    builtinAgent: { approvalMode: "workspace_auto" },
    defaults: {
      defaultTarget: { type: "agent", runtimeKind: "codex" },
      writing: null,
      agent: { type: "agent", runtimeKind: "codex" },
      visualUnderstanding: null,
      translation: null,
      imageGeneration: null,
      videoGeneration: null,
      fallbackPolicy: { mode: "strict" },
    },
  };
  expect(boundary.invoke).toHaveBeenCalledExactlyOnceWith("plugin:ai|validate_model_settings", {
    settings: canonical,
  });
  expect(boundary.set).toHaveBeenCalledExactlyOnceWith("ai.models", {
    schemaVersion: AI_SETTINGS_SCHEMA_VERSION,
    value: canonical,
  });
  expect(boundary.save).toHaveBeenCalledOnce();
});

it("rejects URL credentials before validation or store writes", async () => {
  const value = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  value.connections.push({
    id: "unsafe",
    name: "Unsafe",
    provider: "openai",
    baseUrl: "https://user:secret@models.example.test/v1",
    enabled: true,
    models: [],
  });

  await expect(saveAiModelSettings(value)).rejects.toThrow("Invalid AI provider URL");

  expect(boundary.invoke).not.toHaveBeenCalled();
  expect(boundary.set).not.toHaveBeenCalled();
  expect(boundary.save).not.toHaveBeenCalled();
});
