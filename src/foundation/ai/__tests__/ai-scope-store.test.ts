import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAiScopeStore } from "../ai-scope-store";
import { createDefaultExternalAgentSettings } from "../schema/external-agents";
import { DEFAULT_AI_MODEL_SETTINGS } from "../schema/model-settings";

const storeMock = vi.hoisted(() => ({
  settings: undefined as unknown as typeof DEFAULT_AI_MODEL_SETTINGS,
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));

vi.mock("../ai-settings-store", () => ({ useAiSettingsStore: () => storeMock }));
vi.mock("../../ipc/invoke-command", () => ({ invokeCommand: storeMock.invoke }));

function seedTargets() {
  storeMock.settings.connections = [
    {
      id: "openai",
      name: "OpenAI",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      enabled: true,
      models: [{ id: "gpt-5", name: "GPT-5", model: "gpt-5", kind: "chat", traits: ["tools"] }],
    },
    {
      id: "anthropic",
      name: "Anthropic",
      provider: "anthropic",
      baseUrl: "https://api.anthropic.com",
      enabled: true,
      models: [{ id: "claude", name: "Claude", model: "claude-sonnet", kind: "chat", traits: ["tools"] }],
    },
    {
      id: "ollama",
      name: "Ollama",
      provider: "ollama",
      baseUrl: "http://127.0.0.1:11434",
      enabled: true,
      models: [{ id: "qwen-local", name: "Qwen Local", model: "qwen3", kind: "chat", traits: ["tools"] }],
    },
  ];
  storeMock.settings.desktopAgents = [createDefaultExternalAgentSettings("codex", true)];
}

describe("three-scope AI target evaluation and SQLite Space policy", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    storeMock.settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    seedTargets();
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

  it("deduplicates concurrent ensureSpacePolicyLoaded calls for the same spaceId", async () => {
    let resolveLoad!: (value: unknown) => void;
    storeMock.invoke.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );
    const scope = useAiScopeStore();
    const first = scope.ensureSpacePolicyLoaded("s1");
    const second = scope.ensureSpacePolicyLoaded("s1");
    expect(storeMock.invoke).toHaveBeenCalledTimes(1);

    resolveLoad({ spaceId: "s1", privacyTier: "local_only", purposeTargets: {} });
    const [r1, r2] = await Promise.all([first, second]);
    expect(r1).toEqual({ spaceId: "s1", privacyTier: "local_only", purposeTargets: {} });
    expect(r2).toEqual(r1);
    expect(scope.getSpacePrivacyTier("s1")).toBe("local_only");
  });

  it("surfaces IPC load failures without masking them as standard policy and allows retry", async () => {
    storeMock.invoke
      .mockRejectedValueOnce(new Error("SQLite locked"))
      .mockResolvedValueOnce({ spaceId: "s1", privacyTier: "local_only", purposeTargets: {} });

    const scope = useAiScopeStore();
    await expect(scope.ensureSpacePolicyLoaded("s1")).rejects.toThrow("SQLite locked");
    expect(scope.getSpacePolicyError("s1")).toBeInstanceOf(Error);

    const loaded = await scope.ensureSpacePolicyLoaded("s1");
    expect(loaded?.privacyTier).toBe("local_only");
    expect(scope.getSpacePolicyError("s1")).toBeUndefined();
    expect(storeMock.invoke).toHaveBeenCalledTimes(2);
  });

  it("serializes rapid persistSpacePolicy mutations per spaceId without losing updates", async () => {
    const resolvers: Array<() => void> = [];
    const seenPolicies: unknown[] = [];
    storeMock.invoke.mockImplementation((cmd, args) => {
      if (cmd === "plugin:spaces|save_space_ai_policy") {
        seenPolicies.push(structuredClone(args?.policy));
        return new Promise((resolve) => {
          resolvers.push(() => resolve(args?.policy));
        });
      }
      return Promise.resolve({ spaceId: args?.spaceId, privacyTier: "standard", purposeTargets: {} });
    });

    const scope = useAiScopeStore();
    await scope.ensureSpacePolicyLoaded("s1");
    storeMock.invoke.mockClear();

    const target = { type: "model" as const, connectionId: "ollama", modelId: "qwen-local" };
    const first = scope.setSpacePolicy("s1", "agent", target);
    const second = scope.setSpacePrivacyTier("s1", "local_only");

    await Promise.resolve();
    expect(storeMock.invoke).toHaveBeenCalledTimes(1);

    resolvers.shift()!();
    await first;
    await Promise.resolve();
    expect(storeMock.invoke).toHaveBeenCalledTimes(2);

    resolvers.shift()!();
    await second;

    expect(seenPolicies).toEqual([
      { spaceId: "s1", privacyTier: "standard", purposeTargets: { agent: target } },
      { spaceId: "s1", privacyTier: "local_only", purposeTargets: { agent: target } },
    ]);
    expect(scope.getSpacePrivacyTier("s1")).toBe("local_only");
    expect(scope.getSpacePolicy("s1", "agent")).toEqual(target);
  });

  it("falls back cleanly when space or session targets are stale, disabled, or forbidden under local_only", async () => {
    const cloudTarget = { type: "model" as const, connectionId: "openai", modelId: "gpt-5" };
    const anthropicTarget = { type: "model" as const, connectionId: "anthropic", modelId: "claude" };
    const localTarget = { type: "model" as const, connectionId: "ollama", modelId: "qwen-local" };
    const agentTarget = { type: "agent" as const, runtimeKind: "codex" as const };
    storeMock.settings.defaults.agent = cloudTarget;

    const scope = useAiScopeStore();
    await scope.setSpacePolicy("s1", "agent", anthropicTarget);
    // Disable anthropic -> stale space target falls back to global
    storeMock.settings.connections[1]!.enabled = false;
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1" })).toEqual({
      target: cloudTarget,
      origin: "global",
    });

    // Enable local_only -> cloud global and desktop agent session override are forbidden
    await scope.setSpacePrivacyTier("s1", "local_only");
    scope.setSessionOverride("c1", "agent", agentTarget);
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: undefined,
      origin: "none",
    });

    // Loopback space target is allowed under local_only
    await scope.setSpacePolicy("s1", "agent", localTarget);
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "s1", sessionId: "c1" })).toEqual({
      target: localTarget,
      origin: "space",
    });
  });

  it("reverts optimistic cache and surfaces persistence errors when saving fails", async () => {
    const scope = useAiScopeStore();
    await scope.ensureSpacePolicyLoaded("s1");
    storeMock.invoke.mockRejectedValueOnce(new Error("SQLite busy"));
    await expect(scope.setSpacePrivacyTier("s1", "local_only")).rejects.toThrow("SQLite busy");
    expect(scope.getSpacePrivacyTier("s1")).toBe("standard");
  });

  it("hydrates persisted Space policy before writing so existing purposeTargets are never clobbered", async () => {
    const existingTarget = { type: "model" as const, connectionId: "ollama", modelId: "qwen-local" };
    storeMock.invoke.mockImplementation((cmd, args) => {
      if (cmd === "plugin:spaces|get_space_ai_policy") {
        return Promise.resolve({
          spaceId: args?.spaceId,
          privacyTier: "standard",
          purposeTargets: { writing: existingTarget },
        });
      }
      return Promise.resolve(args?.policy);
    });

    const scope = useAiScopeStore();
    await scope.setSpacePrivacyTier("s2", "local_only");
    expect(scope.getSpacePrivacyTier("s2")).toBe("local_only");
    expect(scope.getSpacePolicy("s2", "writing")).toEqual(existingTarget);
  });
});
