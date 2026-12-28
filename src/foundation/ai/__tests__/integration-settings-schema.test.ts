import { describe, expect, it } from "vitest";

import type { ProviderDescriptor } from "../../../shared/contracts/generated/ai/ProviderDescriptor";
import { executionCapabilities } from "../../../shared/contracts/generated/core/contract-values";
import { AI_SETTINGS_SCHEMA_VERSION, decodeAiModelSettings } from "../integration-settings";
import { createDefaultExternalAgentSettings } from "../schema/external-agents";
import {
  createAiModelSettingsSchema,
  DEFAULT_AI_MODEL_SETTINGS,
  modelSupportsCapability,
} from "../schema/model-settings";

describe("integration settings persisted contracts", () => {
  it("defaults without built-in AI models or connections", () => {
    expect(DEFAULT_AI_MODEL_SETTINGS.connections).toEqual([]);
    expect(DEFAULT_AI_MODEL_SETTINGS.defaults).toEqual({
      writing: null,
      agent: null,
      visualUnderstanding: null,
      translation: null,
      imageGeneration: null,
      videoGeneration: null,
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
          kind: "chat",
          traits: ["tools"],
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

  it("rejects malformed or unenabled desktop Agent identities and undeclared deliverables", () => {
    const value = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    value.desktopAgents = [createDefaultExternalAgentSettings("codex", true)];
    value.defaults.imageGeneration = { type: "agent", runtimeKind: "codex" };
    expect(() => decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value })).toThrow(
      /image artifact delivery/u,
    );

    value.desktopAgents[0]!.deliverables = ["image"];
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

  it("rejects duplicate traits and traits on non-chat models", () => {
    const duplicateTraits = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    duplicateTraits.connections.push({
      id: "c1",
      name: "OpenAI",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      enabled: true,
      models: [{ id: "m1", name: "M1", model: "gpt-5", kind: "chat", traits: ["tools", "tools"] }],
    });
    expect(() =>
      decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value: duplicateTraits }),
    ).toThrow(/Duplicate chat model trait/u);

    const imageWithTraits = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    imageWithTraits.connections.push({
      id: "c2",
      name: "OpenAI",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      enabled: true,
      models: [{ id: "m2", name: "M2", model: "gpt-image", kind: "image", traits: ["vision"] }],
    });
    expect(() =>
      decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value: imageWithTraits }),
    ).toThrow(/Only chat models/u);
  });

  it("enforces provider supportedModelKinds and non-null chatProtocol for agent default when descriptors are loaded", () => {
    const providers: ProviderDescriptor[] = [
      {
        id: "kling",
        displayName: "Kling",
        logoUrl: null,
        logoMonochrome: false,
        defaultBaseUrl: "https://api.klingai.com",
        endpointPresets: [],
        supportedModelKinds: ["image", "video"],
        chatProtocol: null,
        isLocal: false,
        isManaged: false,
        supportsModelListing: false,
      },
      {
        id: "media-no-chat",
        displayName: "MediaOnly",
        logoUrl: null,
        logoMonochrome: false,
        defaultBaseUrl: "https://media.example.test",
        endpointPresets: [],
        supportedModelKinds: ["chat", "image"],
        chatProtocol: null,
        isLocal: false,
        isManaged: false,
        supportsModelListing: false,
      },
    ];
    const schema = createAiModelSettingsSchema(providers);

    const wrongKind = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    wrongKind.connections.push({
      id: "k1",
      name: "Kling",
      provider: "kling",
      baseUrl: "https://api.klingai.com",
      enabled: true,
      models: [{ id: "m1", name: "Chat", model: "chat", kind: "chat", traits: ["tools"] }],
    });
    expect(() => schema.parse(wrongKind)).toThrow(/does not support chat models/u);

    const noChatProtocolAgent = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    noChatProtocolAgent.connections.push({
      id: "m1",
      name: "MediaOnly",
      provider: "media-no-chat",
      baseUrl: "https://media.example.test",
      enabled: true,
      models: [{ id: "chat-1", name: "Chat", model: "chat-1", kind: "chat", traits: ["tools"] }],
    });
    noChatProtocolAgent.defaults.agent = { type: "model", connectionId: "m1", modelId: "chat-1" };
    expect(() => schema.parse(noChatProtocolAgent)).toThrow(/Invalid tool-calling model target/u);
  });

  it("maps every generated execution capability cleanly across model kinds and traits", () => {
    const fullChat = { kind: "chat" as const, traits: ["tools" as const, "vision" as const] };
    const imageModel = { kind: "image" as const, traits: [] };
    const videoModel = { kind: "video" as const, traits: [] };
    const supported = executionCapabilities.filter(
      (capability) =>
        modelSupportsCapability(fullChat, capability) ||
        modelSupportsCapability(imageModel, capability) ||
        modelSupportsCapability(videoModel, capability),
    );
    expect(supported).toEqual([...executionCapabilities]);
  });
});
