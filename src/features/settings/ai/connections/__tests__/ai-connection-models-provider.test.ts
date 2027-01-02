import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_AI_MODEL_SETTINGS } from "../../../../../foundation/ai/schema/model-settings";
import { i18n } from "../../../../../foundation/i18n/instance";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ai/ProviderModelOption";
import {
  settingsLeaveCoordinatorKey,
  type SettingsLeaveCoordinator,
} from "../../../../../shared/contracts/settings-leave";
import type * as ConnectionSettingsModule from "../../connection-settings";
import AiModelEditor from "../../models/presentation/AiModelEditor.vue";
import type * as ProvidersModule from "../../providers";
import AiConnectionModels from "../presentation/AiConnectionModels.vue";

const mocks = vi.hoisted(() => ({
  describeModelSpec: vi.fn<(provider: string, model: string) => Promise<ModelSpec>>(),
  fetchProviderModels: vi.fn<(connectionId: string) => Promise<ProviderModelOption[]>>(),
  addAiConnectionModels:
    vi.fn<(connectionId: string, models: readonly AiModelDefinition[]) => Promise<number>>(),
  syncAiConnectionModels:
    vi.fn<
      (
        connectionId: string,
        changes: { additions: readonly AiModelDefinition[]; updates: readonly AiModelDefinition[] },
      ) => Promise<{ addedCount: number; updatedCount: number }>
    >(),
  toastSuccess: vi.fn<(msg: string, options?: { description?: string }) => void>(),
  toastInfo: vi.fn<(msg: string, options?: { description?: string }) => void>(),
  toastError: vi.fn<(msg: string) => void>(),
}));

vi.mock("../../../../../shared/ui/toast", () => ({
  toast: {
    success: mocks.toastSuccess,
    info: mocks.toastInfo,
    error: mocks.toastError,
  },
}));
vi.mock("../../../../../foundation/ai/model-spec", () => ({
  describeModelSpec: mocks.describeModelSpec,
  modelSpecQueryOptions: () => ({
    queryKey: ["ai", "model-spec"],
    queryFn: async () => ({ kind: "image", traits: [], image: null, video: null, provenance: "protocol" }),
    enabled: false,
  }),
}));
vi.mock("../../providers", async (importOriginal) => {
  const actual = await importOriginal<typeof ProvidersModule>();
  return {
    ...actual,
    fetchProviderModels: mocks.fetchProviderModels,
  };
});
vi.mock("../../connection-settings", async (importOriginal) => {
  const actual = await importOriginal<typeof ConnectionSettingsModule>();
  return {
    ...actual,
    addAiConnectionModels: mocks.addAiConnectionModels,
    syncAiConnectionModels: mocks.syncAiConnectionModels,
  };
});

const KLING: ProviderDescriptor = {
  id: "kling",
  displayName: "Kling AI",
  logoUrl: null,
  logoMonochrome: false,
  defaultBaseUrl: "https://api.klingai.com",
  endpointPresets: [],
  supportedModelKinds: ["image", "video"],
  textProtocol: null,
  isLocal: false,
  isManaged: false,
  supportsModelListing: false,
};
const OPENAI: ProviderDescriptor = {
  id: "openai",
  displayName: "OpenAI",
  logoUrl: null,
  logoMonochrome: false,
  defaultBaseUrl: "https://api.openai.com/v1",
  endpointPresets: [],
  supportedModelKinds: ["text", "image"],
  textProtocol: "openai_responses",
  isLocal: false,
  isManaged: false,
  supportsModelListing: true,
};
const connection: AiConnectionSettings = {
  id: "conn-1",
  name: "Kling AI",
  provider: "kling",
  baseUrl: KLING.defaultBaseUrl,
  enabled: true,
  models: [],
};
const leaveCoordinator: SettingsLeaveCoordinator = {
  register: () => () => {},
  async requestLeave() {},
};

describe("connection model editor wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens the model editor against the connection's own provider", async () => {
    const wrapper = mount(AiConnectionModels, {
      props: {
        connection,
        allConnections: [connection],
        providers: [KLING],
        defaults: DEFAULT_AI_MODEL_SETTINGS.defaults,
      },
      global: {
        plugins: [i18n],
        provide: { [settingsLeaveCoordinatorKey as symbol]: leaveCoordinator },
        stubs: { AiModelEditor: true },
      },
    });

    expect(wrapper.findComponent(AiModelEditor).exists()).toBe(false);
    await wrapper.get("button").trigger("click");
    await flushPromises();

    const editor = wrapper.findComponent(AiModelEditor);
    expect(editor.props("provider")).toBe("kling");
    expect(editor.props("allowedKinds")).toEqual(["image", "video"]);
    wrapper.unmount();
  });

  it("consults model spec during bulk sync, avoids blind traits, skips unsupported kinds, and notifies on truncation", async () => {
    const openaiConn: AiConnectionSettings = {
      id: "conn-openai",
      name: "OpenAI",
      provider: "openai",
      baseUrl: OPENAI.defaultBaseUrl,
      enabled: true,
      models: [],
    };
    const remoteModels: ProviderModelOption[] = [
      { id: "gpt-5", displayName: "GPT-5" },
      { id: "gpt-image-1", displayName: "GPT Image" },
      { id: "veo-unsupported", displayName: "Veo" },
      { id: "custom-unknown", displayName: "Custom Unknown" },
      ...Array.from({ length: 18 }, (_, i) => ({ id: `extra-${i}` })),
    ];
    mocks.fetchProviderModels.mockResolvedValueOnce(remoteModels);
    mocks.describeModelSpec.mockImplementation(async (_provider, id) => {
      if (id === "gpt-5") {
        return {
          kind: "text",
          traits: ["reasoning", "tools"],
          image: null,
          video: null,
          provenance: "catalog",
        };
      }
      if (id === "gpt-image-1") {
        return { kind: "image", traits: [], image: null, video: null, provenance: "catalog" };
      }
      if (id === "veo-unsupported") {
        return { kind: "video", traits: [], image: null, video: null, provenance: "catalog" };
      }
      return { kind: "text", traits: ["tools", "vision"], image: null, video: null, provenance: "protocol" };
    });
    mocks.addAiConnectionModels.mockImplementation(async (_id, models) => models.length);

    const wrapper = mount(AiConnectionModels, {
      props: {
        connection: openaiConn,
        allConnections: [openaiConn],
        providers: [OPENAI],
        defaults: DEFAULT_AI_MODEL_SETTINGS.defaults,
      },
      global: {
        plugins: [i18n],
        provide: { [settingsLeaveCoordinatorKey as symbol]: leaveCoordinator },
        stubs: { AiModelEditor: true },
      },
    });

    await wrapper.get('[data-testid="connection-models-sync"]').trigger("click");
    await flushPromises();

    expect(mocks.addAiConnectionModels).toHaveBeenCalledOnce();
    const added = mocks.addAiConnectionModels.mock.calls[0]![1];
    // Batch is capped at 20, minus 1 unsupported video model = 19 models added
    expect(added).toHaveLength(19);
    expect(added.find((m) => m.model === "gpt-5")).toMatchObject({
      kind: "text",
      traits: ["reasoning", "tools"],
    });
    expect(added.find((m) => m.model === "gpt-image-1")).toMatchObject({
      kind: "image",
      traits: [],
    });
    expect(added.find((m) => m.model === "veo-unsupported")).toBeUndefined();
    // Unknown/protocol-fallback models must NOT blindly receive ["tools", "vision"]
    expect(added.find((m) => m.model === "custom-unknown")).toMatchObject({
      kind: "text",
      traits: [],
    });
    expect(mocks.toastSuccess).toHaveBeenCalledOnce();
    // Both skipped (1) and truncated (2) notices are folded into the single sync toast description
    expect(mocks.toastInfo).not.toHaveBeenCalled();
    const syncDescription = mocks.toastSuccess.mock.calls[0]![1]?.description ?? "";
    expect(syncDescription).toContain("1");
    expect(syncDescription).toContain("2");
    wrapper.unmount();
  });
});
