import { describe, expect, it } from "vitest";
import { isProxy, reactive } from "vue";

import { availableExecutionTargets, availableModelTargets, defaultExecutionTarget } from "../ai-execution";
import { createDefaultExternalAgentSettings } from "../schema/external-agents";
import { DEFAULT_AI_MODEL_SETTINGS } from "../schema/model-settings";
import { formatTargetKey, parseTargetKey } from "../target-key";

describe("execution target options", () => {
  it("returns a plain default target when settings are reactive", () => {
    const settings = reactive(structuredClone(DEFAULT_AI_MODEL_SETTINGS));
    settings.defaults.agent = {
      type: "model",
      connectionId: "local-provider",
      modelId: "knowledge-model",
    };

    const target = defaultExecutionTarget(settings, "agent");

    expect(target).toEqual({
      type: "model",
      connectionId: "local-provider",
      modelId: "knowledge-model",
    });
    expect(isProxy(target)).toBe(false);
    expect(() => structuredClone(target)).not.toThrow();
  });

  it.each(["visual-understanding", "image-generation", "video-generation"] as const)(
    "offers a configured model with the capability required by %s",
    (purpose) => {
      const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
      settings.connections.push({
        id: "media",
        name: "Media",
        provider: "openai",
        baseUrl: "https://api.openai.com/v1/",
        enabled: true,
        models: [
          {
            id: "omni",
            name: "Omni",
            model: "omni",
            capabilities: ["vision-understanding", "image-generation", "video-generation"],
          },
        ],
      });
      const [option] = availableExecutionTargets(settings, purpose);
      expect(option).toMatchObject({
        target: { type: "model", connectionId: "media", modelId: "omni" },
      });
    },
  );

  it("excludes disabled connections from available execution targets", () => {
    const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    settings.connections.push({
      id: "paused",
      name: "Paused",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1/",
      enabled: false,
      models: [
        {
          id: "gpt-5",
          name: "GPT-5",
          model: "gpt-5",
          capabilities: ["text-generation", "tool-calling"],
        },
      ],
    });
    expect(availableModelTargets(settings, "agent")).toEqual([]);
  });

  it("only offers desktop Agents for media delegation when capability is explicitly declared", () => {
    const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    settings.desktopAgents.push(createDefaultExternalAgentSettings("codex", true));
    expect(availableExecutionTargets(settings, "agent")).toMatchObject([
      { target: { type: "agent", runtimeKind: "codex" } },
    ]);
    expect(availableExecutionTargets(settings, "image-generation")).toEqual([]);
    expect(availableExecutionTargets(settings, "video-generation")).toEqual([]);
    expect(availableModelTargets(settings, "image-generation")).toEqual([]);

    settings.desktopAgents[0]!.capabilities = ["image-generation"];
    expect(availableExecutionTargets(settings, "image-generation")).toMatchObject([
      { target: { type: "agent", runtimeKind: "codex" } },
    ]);
    expect(availableExecutionTargets(settings, "video-generation")).toEqual([]);
  });
});

it("keeps distinct model references separate when identifiers contain separators", () => {
  const left = { type: "model" as const, connectionId: "a:b", modelId: "c" };
  const right = { type: "model" as const, connectionId: "a", modelId: "b:c" };
  const options = availableModelTargets({
    connections: [left, right].map(({ connectionId, modelId }) => ({
      id: connectionId,
      name: connectionId,
      provider: "openai",
      baseUrl: "https://api.openai.com/v1/",
      enabled: true,
      models: [
        {
          id: modelId,
          name: modelId,
          model: modelId,
          capabilities: ["text-generation"],
        },
      ],
    })),
  });
  expect(options[0]!.value).not.toBe(options[1]!.value);
  expect(parseTargetKey(formatTargetKey(left))).toEqual(left);
  expect(parseTargetKey(formatTargetKey(right))).toEqual(right);
});

it("does not choose an executor just because it was enabled", () => {
  const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  settings.desktopAgents = [createDefaultExternalAgentSettings("codex", true)];
  expect(defaultExecutionTarget(settings, "agent")).toBeNull();
});
