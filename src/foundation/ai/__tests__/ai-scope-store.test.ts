import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAiScopeStore } from "../ai-scope-store";
import { DEFAULT_AI_MODEL_SETTINGS } from "../schema/model-settings";

const storeMock = vi.hoisted(() => ({
  settings: undefined as unknown as typeof DEFAULT_AI_MODEL_SETTINGS,
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));

vi.mock("../ai-settings-store", () => ({ useAiSettingsStore: () => storeMock }));
vi.mock("../../ipc/invoke-command", () => ({ invokeCommand: storeMock.invoke }));

describe("three-scope AI target evaluation and SQLite Space policy", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    storeMock.settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    storeMock.invoke.mockReset().mockImplementation(async (cmd, args) => {
      if (cmd === "plugin:spaces|save_space_ai_policy") {
        return args?.policy;
      }
      return { spaceId: args?.spaceId, privacyTier: "standard", purposeTargets: {} };
    });
  });

  it("evaluates sessionOverride ?? spacePolicy ?? globalRouteSlot in strict precedence", async () => {
    const globalTarget = { type: "model" as const, connectionId: "openai", modelId: "gpt-5" };
    const spaceTarget = { type: "model" as const, connectionId: "anthropic", modelId: "claude" };
    const sessionTarget = { type: "agent" as const, runtimeKind: "codex" as const };
    storeMock.settings.defaults.agent = globalTarget;

    const scope = useAiScopeStore();
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: globalTarget,
      origin: "global",
    });

    await scope.setSpacePolicy("s1", "agent", spaceTarget);
    expect(storeMock.invoke).toHaveBeenCalledWith("plugin:spaces|save_space_ai_policy", {
      policy: { spaceId: "s1", privacyTier: "standard", purposeTargets: { agent: spaceTarget } },
    });
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: spaceTarget,
      origin: "space",
    });
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s2", sessionId: "c2" })).toEqual({
      target: globalTarget,
      origin: "global",
    });

    await scope.setSpacePrivacyTier("s1", "local_only");
    expect(scope.getSpacePrivacyTier("s1")).toBe("local_only");

    scope.setSessionOverride("c1", "agent", sessionTarget);
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: sessionTarget,
      origin: "session",
    });
    expect(storeMock.settings.defaults.agent).toEqual(globalTarget);

    scope.setSessionOverride("c1", "agent", undefined);
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: spaceTarget,
      origin: "space",
    });
  });

  it("reverts optimistic cache and surfaces persistence errors when saving fails", async () => {
    storeMock.invoke.mockRejectedValueOnce(new Error("SQLite busy"));
    const scope = useAiScopeStore();
    await expect(scope.setSpacePrivacyTier("s1", "local_only")).rejects.toThrow("SQLite busy");
    expect(scope.getSpacePrivacyTier("s1")).toBe("standard");
  });
});
