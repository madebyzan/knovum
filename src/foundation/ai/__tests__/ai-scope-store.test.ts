import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAiScopeStore } from "../ai-scope-store";
import { DEFAULT_AI_MODEL_SETTINGS } from "../schema/model-settings";

const storeMock = vi.hoisted(() => ({
  settings: undefined as unknown as typeof DEFAULT_AI_MODEL_SETTINGS,
}));

vi.mock("../ai-settings-store", () => ({ useAiSettingsStore: () => storeMock }));

describe("three-scope AI target evaluation", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    storeMock.settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  });

  it("evaluates sessionOverride ?? spacePolicy ?? globalRouteSlot in strict precedence", () => {
    const globalTarget = { type: "model" as const, connectionId: "openai", modelId: "gpt-5" };
    const spaceTarget = { type: "model" as const, connectionId: "anthropic", modelId: "claude" };
    const sessionTarget = { type: "agent" as const, runtimeKind: "codex" as const };
    storeMock.settings.defaults.agent = globalTarget;

    const scope = useAiScopeStore();
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: globalTarget,
      origin: "global",
    });

    scope.setSpacePolicy("s1", "agent", spaceTarget);
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: spaceTarget,
      origin: "space",
    });
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s2", sessionId: "c2" })).toEqual({
      target: globalTarget,
      origin: "global",
    });

    scope.setSessionOverride("c1", "agent", sessionTarget);
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: sessionTarget,
      origin: "session",
    });
    // Never mutates global defaults.
    expect(storeMock.settings.defaults.agent).toEqual(globalTarget);

    scope.setSessionOverride("c1", "agent", undefined);
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: spaceTarget,
      origin: "space",
    });
  });
});
