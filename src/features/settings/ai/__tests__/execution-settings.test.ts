import { beforeEach, expect, it, vi } from "vitest";

import {
  aiModelSettingsSchema,
  DEFAULT_AI_MODEL_SETTINGS,
} from "../../../../foundation/ai/schema/model-settings";
import { disableExternalAgent, enableExternalAgent, setDefaultExecutionTarget } from "../execution-settings";

const state = vi.hoisted(() => ({
  settings: {} as typeof DEFAULT_AI_MODEL_SETTINGS,
  flush: vi.fn<() => Promise<void>>(),
}));
vi.mock("../../../../foundation/ai/ai-settings-store", () => ({ useAiSettingsStore: () => state }));

beforeEach(() => {
  state.settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  state.settings.desktopAgents = [
    { kind: "codex", enabled: true },
    { kind: "gemini_cli", enabled: true },
  ];
  state.settings.defaults.defaultTarget = { type: "agent", runtimeKind: "codex" };
  state.settings.defaults.writing = { type: "agent", runtimeKind: "codex" };
  state.settings.defaults.translation = { type: "agent", runtimeKind: "gemini_cli" };
  state.flush.mockReset().mockResolvedValue(undefined);
});

it("disables an Agent and clears exactly the defaults that reference it", async () => {
  await disableExternalAgent("codex");
  expect(state.settings.defaults.defaultTarget).toBeNull();
  expect(state.settings.defaults.writing).toBeNull();
  expect(state.settings.defaults.translation).toEqual({ type: "agent", runtimeKind: "gemini_cli" });
  expect(aiModelSettingsSchema.safeParse(state.settings).success).toBe(true);
});

it("enables an Agent without touching the existing routes", async () => {
  const previousDefaults = structuredClone(state.settings.defaults);
  await enableExternalAgent("qoder_cli");
  expect(state.settings.desktopAgents).toContainEqual({ kind: "qoder_cli", enabled: true });
  expect(state.settings.defaults).toEqual(previousDefaults);
  expect(aiModelSettingsSchema.safeParse(state.settings).success).toBe(true);
});

it("restores the enabled Agent and its routes when saving fails", async () => {
  const previous = structuredClone(state.settings);
  const failure = new Error("save failed");
  state.flush.mockRejectedValueOnce(failure);
  await expect(disableExternalAgent("codex")).rejects.toBe(failure);
  expect(state.settings).toEqual(previous);
});

it("queues route edits until a failed Agent mutation has rolled back", async () => {
  let rejectSave!: (error: Error) => void;
  state.flush.mockReturnValueOnce(
    new Promise<void>((_resolve, reject) => {
      rejectSave = reject;
    }),
  );
  const disabling = disableExternalAgent("codex");
  const failure = new Error("Agent save failed");
  const settlement = disabling.catch((error: unknown) => error);
  await vi.waitFor(() => expect(state.flush).toHaveBeenCalledOnce());
  const target = { type: "agent", runtimeKind: "codex" } as const;
  const route = setDefaultExecutionTarget("translation", target);
  expect(state.settings.defaults.translation).toEqual({ type: "agent", runtimeKind: "gemini_cli" });
  rejectSave(failure);
  expect(await settlement).toBe(failure);
  await route;
  expect(state.settings.defaults.translation).toEqual(target);
});

it("restores only the changed route after persistence fails", async () => {
  const previous = structuredClone(state.settings.defaults);
  const failure = new Error("Route save failed");
  state.flush.mockRejectedValueOnce(failure);
  await expect(setDefaultExecutionTarget("writing", null)).rejects.toBe(failure);
  expect(state.settings.defaults).toEqual(previous);
});
