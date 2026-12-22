import { beforeEach, expect, it, vi } from "vitest";

import { createDefaultExternalAgentSettings } from "../../../../foundation/ai/schema/external-agents";
import {
  aiModelSettingsSchema,
  DEFAULT_AI_MODEL_SETTINGS,
  type AiModelSettings,
} from "../../../../foundation/ai/schema/model-settings";
import {
  disableExternalAgent,
  enableExternalAgent,
  setDefaultExecutionTarget,
  setRouteFallbackPolicy,
  updateExternalAgent,
} from "../execution-settings";

const state = vi.hoisted(() => ({
  settings: {} as AiModelSettings,
  commitImpl: vi.fn<(mutator: (draft: AiModelSettings) => void) => Promise<void>>(),
  commit: async (mutator: (draft: AiModelSettings) => void) => state.commitImpl(mutator),
}));
vi.mock("../../../../foundation/ai/ai-settings-store", () => ({ useAiSettingsStore: () => state }));

function applyCommit(mutator: (draft: AiModelSettings) => void) {
  const next = structuredClone(state.settings);
  mutator(next);
  state.settings = next;
  return Promise.resolve();
}

beforeEach(() => {
  state.settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  state.settings.desktopAgents = [
    createDefaultExternalAgentSettings("codex", true),
    createDefaultExternalAgentSettings("gemini_cli", true),
  ];
  state.settings.defaults.defaultTarget = { type: "agent", runtimeKind: "codex" };
  state.settings.defaults.agent = { type: "agent", runtimeKind: "codex" };
  state.settings.defaults.translation = { type: "agent", runtimeKind: "gemini_cli" };
  state.commitImpl.mockReset().mockImplementation(applyCommit);
});

it("disables an Agent and clears exactly the defaults that reference it", async () => {
  await disableExternalAgent("codex");
  expect(state.settings.defaults.defaultTarget).toBeNull();
  expect(state.settings.defaults.agent).toBeNull();
  expect(state.settings.defaults.translation).toEqual({ type: "agent", runtimeKind: "gemini_cli" });
  expect(aiModelSettingsSchema.safeParse(state.settings).success).toBe(true);
});

it("enables an Agent with safe Ask + untrusted-downgrade defaults without touching existing routes", async () => {
  const previousDefaults = structuredClone(state.settings.defaults);
  await enableExternalAgent("qoder_cli");
  expect(state.settings.desktopAgents).toContainEqual(createDefaultExternalAgentSettings("qoder_cli", true));
  expect(state.settings.defaults).toEqual(previousDefaults);
  expect(aiModelSettingsSchema.safeParse(state.settings).success).toBe(true);
});

it("clears delegated media slots when media capability is revoked from an Agent", async () => {
  await updateExternalAgent("codex", { capabilities: ["image-generation"] });
  await setDefaultExecutionTarget("imageGeneration", { type: "agent", runtimeKind: "codex" });
  expect(state.settings.defaults.imageGeneration).toEqual({ type: "agent", runtimeKind: "codex" });

  await updateExternalAgent("codex", { capabilities: [] });
  expect(state.settings.defaults.imageGeneration).toBeNull();
});

it("updates route fallback policy cleanly", async () => {
  await setRouteFallbackPolicy({
    mode: "ordered_chain",
    chain: [{ type: "agent", runtimeKind: "gemini_cli" }],
  });
  expect(state.settings.defaults.fallbackPolicy).toEqual({
    mode: "ordered_chain",
    chain: [{ type: "agent", runtimeKind: "gemini_cli" }],
  });
});

it("preserves prior state when commit fails", async () => {
  const previous = structuredClone(state.settings);
  const failure = new Error("save failed");
  state.commitImpl.mockRejectedValueOnce(failure);
  await expect(disableExternalAgent("codex")).rejects.toBe(failure);
  expect(state.settings).toEqual(previous);
});
