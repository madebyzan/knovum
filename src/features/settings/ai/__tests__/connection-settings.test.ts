import { beforeEach, expect, it, vi } from "vitest";

import {
  DEFAULT_AI_MODEL_SETTINGS,
  type AiModelSettings,
} from "../../../../foundation/ai/schema/model-settings";
import { flushAiSettingsMutations, resetAiSettings } from "../../../../foundation/ai/settings-mutations";
import { runApplicationTransition } from "../../../../foundation/lifecycle/application-transition";
import type { AiConnectionSettings } from "../../../../shared/contracts/generated/ai/AiConnectionSettings";
import { removeAiConnection, saveAiConnection } from "../connection-settings";

const state = vi.hoisted(() => ({
  settings: undefined as unknown as AiModelSettings,
  commitImpl: vi.fn<(mutator: (draft: AiModelSettings) => void) => Promise<void>>(),
  commit: async (mutator: (draft: AiModelSettings) => void) => state.commitImpl(mutator),
  flush: vi.fn<() => Promise<void>>(),
  reset: vi.fn<() => Promise<void>>(),
}));
const secrets = vi.hoisted(() => ({
  deleteSecret: vi.fn<() => Promise<void>>(),
  persistOptionalSecret: vi.fn<() => Promise<void>>(),
}));
vi.mock("../../../../foundation/ai/ai-settings-store", () => ({ useAiSettingsStore: () => state }));
vi.mock("../../../../foundation/secrets/secret-store", () => secrets);

function applyCommit(mutator: (draft: AiModelSettings) => void) {
  const next = structuredClone(state.settings);
  mutator(next);
  state.settings = next;
  return Promise.resolve();
}

const connection: AiConnectionSettings = {
  id: "connection",
  name: "Provider",
  provider: "openai",
  baseUrl: "https://api.openai.com",
  enabled: true,
  models: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  state.settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  state.settings.connections = [structuredClone(connection)];
  state.commitImpl.mockImplementation(applyCommit);
  state.flush.mockResolvedValue(undefined);
  state.reset.mockResolvedValue(undefined);
  secrets.deleteSecret.mockResolvedValue(undefined);
  secrets.persistOptionalSecret.mockResolvedValue(undefined);
});

it("does not change credentials when configuration persistence fails", async () => {
  const failure = new Error("settings failed");
  state.commitImpl.mockRejectedValueOnce(failure);
  await expect(saveAiConnection({ ...connection, name: "Changed" }, "new-key")).rejects.toBe(failure);
  expect(state.settings.connections[0]?.name).toBe("Provider");
  expect(secrets.persistOptionalSecret).not.toHaveBeenCalled();
});

it("retains committed settings and reports a failed credential write", async () => {
  const failure = new Error("secret failed");
  secrets.persistOptionalSecret.mockRejectedValueOnce(failure);
  await expect(saveAiConnection({ ...connection, name: "Changed" }, "new-key")).resolves.toEqual({
    status: "credential-failed",
    cause: failure,
  });
  expect(state.settings.connections[0]?.name).toBe("Changed");
});

it("preserves the original credential failure and rollback failure", async () => {
  const original = new Error("delete failed");
  const rollback = new Error("restore failed");
  secrets.deleteSecret.mockRejectedValueOnce(original);
  state.commitImpl.mockImplementationOnce(applyCommit).mockRejectedValueOnce(rollback);
  const operation = removeAiConnection(connection.id);
  await expect(operation).rejects.toBeInstanceOf(AggregateError);
  await expect(operation).rejects.toMatchObject({ errors: [original, rollback], cause: original });
});

it("does not delete credentials when the initial removal fails", async () => {
  const failure = new Error("settings failed");
  state.commitImpl.mockRejectedValueOnce(failure);
  await expect(removeAiConnection(connection.id)).rejects.toBe(failure);
  expect(state.settings.connections).toHaveLength(1);
  expect(state.commitImpl).toHaveBeenCalledOnce();
  expect(secrets.deleteSecret).not.toHaveBeenCalled();
});

it("serializes another edit until credential work completes", async () => {
  let release!: () => void;
  secrets.persistOptionalSecret.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  const first = saveAiConnection({ ...connection, name: "First" }, "key");
  await vi.waitFor(() => expect(secrets.persistOptionalSecret).toHaveBeenCalledOnce());
  const second = saveAiConnection({ ...connection, name: "Second" }, undefined);
  await Promise.resolve();
  expect(state.settings.connections[0]?.name).toBe("First");
  release();
  await first;
  await second;
  expect(state.settings.connections[0]?.name).toBe("Second");
});

it("waits for credential completion before reset or exit flushing", async () => {
  let release!: () => void;
  secrets.persistOptionalSecret.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  const saving = saveAiConnection(connection, "key");
  await vi.waitFor(() => expect(secrets.persistOptionalSecret).toHaveBeenCalledOnce());
  const resetting = resetAiSettings();
  const closing = flushAiSettingsMutations();
  expect(state.reset).not.toHaveBeenCalled();
  release();
  await Promise.all([saving, resetting, closing]);
  expect(state.reset).toHaveBeenCalledOnce();
  expect(state.flush).toHaveBeenCalledOnce();
});

it("rejects new edits during an application transition while allowing its save barrier", async () => {
  await runApplicationTransition(async () => {
    await expect(saveAiConnection(connection, "key")).rejects.toThrow("transitioning");
    await flushAiSettingsMutations();
  });
  expect(secrets.persistOptionalSecret).not.toHaveBeenCalled();
  expect(state.flush).toHaveBeenCalledOnce();
});

it("restores both the connection at its original index and pre-delete defaults when deleteSecret fails", async () => {
  const backupConnection: AiConnectionSettings = {
    id: "backup",
    name: "Backup",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com",
    enabled: true,
    models: [{ id: "backup-chat", name: "Backup Chat", model: "claude", kind: "chat", traits: ["tools"] }],
  };
  const primaryWithModels: AiConnectionSettings = {
    ...connection,
    models: [{ id: "primary-chat", name: "Primary Chat", model: "gpt-5", kind: "chat", traits: ["tools"] }],
  };
  state.settings.connections = [structuredClone(primaryWithModels), structuredClone(backupConnection)];
  const originalDefault = { type: "model" as const, connectionId: connection.id, modelId: "primary-chat" };
  state.settings.defaults.writing = { ...originalDefault };
  state.settings.defaults.agent = { ...originalDefault };

  const failure = new Error("keychain locked");
  secrets.deleteSecret.mockRejectedValueOnce(failure);

  await expect(
    removeAiConnection(connection.id, {
      writing: { type: "model", connectionId: "backup", modelId: "backup-chat" },
      agent: null,
    }),
  ).rejects.toBe(failure);

  expect(state.settings.connections.map(({ id }) => id)).toEqual([connection.id, "backup"]);
  expect(state.settings.defaults.writing).toEqual(originalDefault);
  expect(state.settings.defaults.agent).toEqual(originalDefault);
});

it("supports heterogeneous per-slot cascade replacements and rejects incompatible targets", async () => {
  const primary: AiConnectionSettings = {
    ...connection,
    models: [
      { id: "chat-1", name: "Chat 1", model: "gpt-5", kind: "chat", traits: ["tools"] },
      { id: "img-1", name: "Img 1", model: "gpt-image", kind: "image", traits: [] },
    ],
  };
  const secondary: AiConnectionSettings = {
    id: "secondary",
    name: "Secondary",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    enabled: true,
    models: [
      { id: "chat-2", name: "Chat 2", model: "gpt-4.1", kind: "chat", traits: [] },
      { id: "img-2", name: "Img 2", model: "dall-e", kind: "image", traits: [] },
    ],
  };
  state.settings.connections = [structuredClone(primary), structuredClone(secondary)];
  state.settings.defaults.writing = { type: "model", connectionId: primary.id, modelId: "chat-1" };
  state.settings.defaults.agent = { type: "model", connectionId: primary.id, modelId: "chat-1" };
  state.settings.defaults.imageGeneration = { type: "model", connectionId: primary.id, modelId: "img-1" };

  // Assigning a tool-less chat model to `agent` must be rejected
  await expect(
    removeAiConnection(primary.id, {
      writing: { type: "model", connectionId: "secondary", modelId: "chat-2" },
      agent: { type: "model", connectionId: "secondary", modelId: "chat-2" },
      imageGeneration: { type: "model", connectionId: "secondary", modelId: "img-2" },
    }),
  ).rejects.toThrow("not compatible");
  expect(state.settings.connections).toHaveLength(2);
  expect(secrets.deleteSecret).not.toHaveBeenCalled();

  // Per-slot compatible reassignment + clearing agent succeeds
  await removeAiConnection(primary.id, {
    writing: { type: "model", connectionId: "secondary", modelId: "chat-2" },
    agent: null,
    imageGeneration: { type: "model", connectionId: "secondary", modelId: "img-2" },
  });
  expect(state.settings.connections.map(({ id }) => id)).toEqual(["secondary"]);
  expect(state.settings.defaults.writing).toEqual({
    type: "model",
    connectionId: "secondary",
    modelId: "chat-2",
  });
  expect(state.settings.defaults.agent).toBeNull();
  expect(state.settings.defaults.imageGeneration).toEqual({
    type: "model",
    connectionId: "secondary",
    modelId: "img-2",
  });
});
