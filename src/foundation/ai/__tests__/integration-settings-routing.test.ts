import { describe, expect, it } from "vitest";

import { defaultExecutionTarget } from "../ai-execution";
import { AI_SETTINGS_SCHEMA_VERSION, decodeAiModelSettings } from "../integration-settings";
import { createDefaultExternalAgentSettings } from "../schema/external-agents";
import { DEFAULT_AI_MODEL_SETTINGS } from "../schema/model-settings";

function configuredSettings() {
  const value = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  value.connections = [
    {
      id: "user-model",
      name: "My model",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      enabled: true,
      models: [
        {
          id: "text",
          name: "Text",
          model: "gpt-4.1",
          capabilities: ["text-generation", "tool-calling"],
        },
      ],
    },
  ];
  value.desktopAgents = [createDefaultExternalAgentSettings("codex", true)];
  value.defaults.writing = { type: "model", connectionId: "user-model", modelId: "text" };
  value.defaults.agent = { type: "agent", runtimeKind: "codex" };
  return value;
}

describe("optional AI execution preferences", () => {
  it("preserves configured accounts and overrides when the global preference is absent", () => {
    const value = configuredSettings();
    const defaults: Record<string, unknown> = { ...value.defaults };
    delete defaults.defaultTarget;
    const raw = { schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value: { ...value, defaults } };
    const stored = structuredClone(raw);

    const decoded = decodeAiModelSettings(raw);

    expect(decoded).toEqual(value);
    expect(raw).toEqual(stored);
    expect(defaultExecutionTarget(decoded, "writing")).toEqual(value.defaults.writing);
    expect(defaultExecutionTarget(decoded, "agent")).toEqual(value.defaults.agent);
    expect(defaultExecutionTarget(decoded, "translation")).toBeNull();
    expect(decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value: decoded })).toEqual(
      decoded,
    );
  });

  it("does not select an installed account when all execution preferences are absent", () => {
    const value = configuredSettings();
    const decoded = decodeAiModelSettings({
      schemaVersion: AI_SETTINGS_SCHEMA_VERSION,
      value: { ...value, defaults: {} },
    });
    expect(decoded).toEqual({ ...value, defaults: DEFAULT_AI_MODEL_SETTINGS.defaults });
    expect(defaultExecutionTarget(decoded, "agent")).toBeNull();
  });

  it("inherits the selected global executor when a function override is absent", () => {
    const value = configuredSettings();
    const target = { type: "agent" as const, runtimeKind: "codex" as const };
    const decoded = decodeAiModelSettings({
      schemaVersion: AI_SETTINGS_SCHEMA_VERSION,
      value: { ...value, defaults: { defaultTarget: target } },
    });
    expect(defaultExecutionTarget(decoded, "agent")).toEqual(target);
  });

  it("rejects unknown fields, missing required data, and dangling selections", () => {
    const value = configuredSettings();
    for (const invalid of [
      { ...value, defaults: { extra: null } },
      { ...value, connections: undefined },
      { ...value, defaults: undefined },
      { ...value, defaults: { defaultTarget: { type: "agent", runtimeKind: "qoder_cli" } } },
    ])
      expect(() =>
        decodeAiModelSettings({ schemaVersion: AI_SETTINGS_SCHEMA_VERSION, value: invalid }),
      ).toThrow(/Unrecognized key|Invalid input|not enabled/u);
  });
});
