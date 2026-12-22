import { describe, expect, it } from "vitest";

import { AI_SETTINGS_SCHEMA_VERSION, decodeAiModelSettings } from "../integration-settings";
import { createDefaultExternalAgentSettings } from "../schema/external-agents";
import { DEFAULT_AI_MODEL_SETTINGS } from "../schema/model-settings";

describe("integration settings persisted contracts", () => {
  it("defaults without built-in AI models or connections and uses strict fallback policy", () => {
    expect(DEFAULT_AI_MODEL_SETTINGS.connections).toEqual([]);
    expect(DEFAULT_AI_MODEL_SETTINGS.defaults).toEqual({
      defaultTarget: null,
      writing: null,
      agent: null,
      visualUnderstanding: null,
      translation: null,
      imageGeneration: null,
      videoGeneration: null,
      fallbackPolicy: { mode: "strict" },
    });
  });

  it("accepts the exact current schemaVersion envelopes and rejects unknown versions", () => {
    expect(
      decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value: DEFAULT_AI_MODEL_SETTINGS }),
    ).toEqual(DEFAULT_AI_MODEL_SETTINGS);
    expect(() => decodeAiModelSettings({ schemaVersion: 99, value: DEFAULT_AI_MODEL_SETTINGS })).toThrow(
      /./u,
    );
  });

  it("accepts user-configured connections including custom provider IDs without persisting credentials", () => {
    const value = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    value.connections.push({
      id: "custom-gateway",
      name: "My Gateway",
      provider: "my-custom-proxy",
      baseUrl: "https://gateway.example.test/v1/",
      enabled: true,
      models: [
        {
          id: "qwen-plus",
          name: "Qwen Plus",
          model: "qwen-plus",
          capabilities: ["text-generation", "tool-calling"],
        },
      ],
    });
    value.defaults.writing = { type: "model", connectionId: "custom-gateway", modelId: "qwen-plus" };
    value.defaults.agent = { type: "model", connectionId: "custom-gateway", modelId: "qwen-plus" };
    expect(decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value })).toEqual(value);
    expect(value.connections[0]).not.toHaveProperty("apiKey");
  });

  it("accepts a provider connection before models are added", () => {
    const value = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    value.connections.push({
      id: "openai",
      name: "OpenAI",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1/",
      enabled: true,
      models: [],
    });
    expect(decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value })).toEqual(value);
  });

  it("rejects malformed or unenabled desktop Agent identities and undeclared media delegation", () => {
    const value = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    value.desktopAgents = [createDefaultExternalAgentSettings("codex", true)];
    value.defaults.imageGeneration = { type: "agent", runtimeKind: "codex" };
    expect(() => decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value })).toThrow(
      /image-generation/u,
    );

    value.desktopAgents[0]!.capabilities = ["image-generation"];
    expect(decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value })).toEqual(value);
  });

  it("rejects incomplete providers instead of persisting editor drafts", () => {
    const value = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    value.connections.push({
      id: "incomplete",
      name: "Incomplete",
      provider: "openai",
      baseUrl: "not-a-url",
      enabled: true,
      models: [],
    });
    expect(() => decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value })).toThrow(/./u);
  });

  it.each(["ftp://models.example.test/v1", "https://user:secret@models.example.test/v1", "https://"])(
    "rejects an unsafe provider URL without reflecting credentials: %s",
    (baseUrl) => {
      const value = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
      value.connections.push({
        id: "unsafe",
        name: "Unsafe",
        provider: "openai",
        baseUrl,
        enabled: true,
        models: [],
      });
      const decodeInvalidSettings = decodeAiModelSettings.bind(undefined, {
        schemaVersion: AI_SETTINGS_SCHEMA_VERSION,
        value,
      });
      expect(decodeInvalidSettings).toThrow("Invalid AI provider URL");
      const error = (() => {
        try {
          decodeInvalidSettings();
        } catch (cause) {
          return cause;
        }
        throw new Error("Expected URL validation to fail");
      })();
      expect(String(error)).not.toContain("secret");
    },
  );
});
