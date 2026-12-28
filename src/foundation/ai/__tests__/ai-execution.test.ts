import { describe, expect, it } from "vitest";
import { isProxy, reactive } from "vue";

import type { ProviderDescriptor } from "../../../shared/contracts/generated/ai/ProviderDescriptor";
import {
  availableExecutionTargets,
  availableModelTargets,
  compatibleReplacementTargets,
  defaultExecutionTarget,
} from "../ai-execution";
import { createDefaultExternalAgentSettings } from "../schema/external-agents";
import { DEFAULT_AI_MODEL_SETTINGS } from "../schema/model-settings";
import { isLoopbackEndpoint } from "../schema/models";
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

  it("filters models cleanly by species (chat/image/video) and chat traits (vision/tools)", () => {
    const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    settings.connections.push({
      id: "media",
      name: "Media",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1/",
      enabled: true,
      models: [
        { id: "chat-vision", name: "Vision Chat", model: "gpt-5", kind: "chat", traits: ["vision", "tools"] },
        { id: "img-gen", name: "Image Gen", model: "gpt-image-2.6", kind: "image", traits: [] },
        { id: "vid-gen", name: "Video Gen", model: "veo-3", kind: "video", traits: [] },
      ],
    });
    expect(availableExecutionTargets(settings, "visual-understanding")).toMatchObject([
      { target: { type: "model", connectionId: "media", modelId: "chat-vision" } },
    ]);
    expect(availableExecutionTargets(settings, "image-generation")).toMatchObject([
      { target: { type: "model", connectionId: "media", modelId: "img-gen" } },
    ]);
    expect(availableExecutionTargets(settings, "video-generation")).toMatchObject([
      { target: { type: "model", connectionId: "media", modelId: "vid-gen" } },
    ]);
  });

  it("excludes disabled connections from available execution targets", () => {
    const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    settings.connections.push({
      id: "paused",
      name: "Paused",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1/",
      enabled: false,
      models: [{ id: "gpt-5", name: "GPT-5", model: "gpt-5", kind: "chat", traits: ["tools"] }],
    });
    expect(availableModelTargets(settings, "agent")).toEqual([]);
  });

  it("offers enabled desktop Agents for subscription tasks and gates media slots by deliverables", () => {
    const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    settings.desktopAgents.push(createDefaultExternalAgentSettings("codex", true));
    for (const purpose of ["agent", "writing", "translation", "visual-understanding"] as const) {
      expect(availableExecutionTargets(settings, purpose)).toMatchObject([
        { target: { type: "agent", runtimeKind: "codex" } },
      ]);
    }
    expect(availableExecutionTargets(settings, "image-generation")).toEqual([]);
    expect(availableExecutionTargets(settings, "video-generation")).toEqual([]);
    expect(availableModelTargets(settings, "image-generation")).toEqual([]);

    settings.desktopAgents[0]!.deliverables = ["image"];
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
      models: [{ id: modelId, name: modelId, model: modelId, kind: "chat", traits: [] }],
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

it("filters compatible cascade replacement targets across slots and provider chatProtocol", () => {
  const providers: ProviderDescriptor[] = [
    {
      id: "openai",
      displayName: "OpenAI",
      logoUrl: null,
      logoMonochrome: false,
      defaultBaseUrl: "https://api.openai.com/v1",
      endpointPresets: [],
      supportedModelKinds: ["chat", "image"],
      chatProtocol: "openai_responses",
      isLocal: false,
      isManaged: false,
      supportsModelListing: true,
    },
    {
      id: "media-only",
      displayName: "Media",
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
  const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  settings.connections = [
    {
      id: "deleting",
      name: "Deleting",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      enabled: true,
      models: [{ id: "m0", name: "M0", model: "gpt-5", kind: "chat", traits: ["tools", "vision"] }],
    },
    {
      id: "surviving",
      name: "Surviving",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      enabled: true,
      models: [
        { id: "chat-only", name: "Chat Only", model: "gpt-4.1", kind: "chat", traits: [] },
        { id: "full-chat", name: "Full Chat", model: "gpt-5", kind: "chat", traits: ["tools", "vision"] },
        { id: "img", name: "Img", model: "gpt-image", kind: "image", traits: [] },
      ],
    },
    {
      id: "no-chat-proto",
      name: "NoChatProto",
      provider: "media-only",
      baseUrl: "https://media.example.test",
      enabled: true,
      models: [{ id: "fake-chat", name: "Fake", model: "fake", kind: "chat", traits: ["tools"] }],
    },
  ];

  // Agent + visualUnderstanding requires tools + vision + non-null chatProtocol
  expect(
    compatibleReplacementTargets(settings, ["agent", "visualUnderstanding"], {
      excludeConnectionId: "deleting",
      providers,
    }),
  ).toMatchObject([{ target: { type: "model", connectionId: "surviving", modelId: "full-chat" } }]);

  // Heterogeneous chat + image has no single compatible model
  expect(
    compatibleReplacementTargets(settings, ["writing", "imageGeneration"], {
      excludeConnectionId: "deleting",
      providers,
    }),
  ).toEqual([]);

  // Image slot only offers image model
  expect(
    compatibleReplacementTargets(settings, ["imageGeneration"], {
      excludeConnectionId: "deleting",
      providers,
    }),
  ).toMatchObject([{ target: { type: "model", connectionId: "surviving", modelId: "img" } }]);
});

it("classifies loopback endpoints accurately for local-only privacy enforcement", () => {
  expect(isLoopbackEndpoint("http://localhost:11434")).toBe(true);
  expect(isLoopbackEndpoint("http://127.0.0.1:8080/v1")).toBe(true);
  expect(isLoopbackEndpoint("http://127.10.20.30:8000")).toBe(true);
  expect(isLoopbackEndpoint("http://[::1]:11434/v1")).toBe(true);
  expect(isLoopbackEndpoint("https://api.openai.com/v1")).toBe(false);
  expect(isLoopbackEndpoint("http://192.168.1.5:11434")).toBe(false);
  expect(isLoopbackEndpoint("http://user:pass@localhost:11434")).toBe(false);
  expect(isLoopbackEndpoint("ftp://localhost:21")).toBe(false);
});
