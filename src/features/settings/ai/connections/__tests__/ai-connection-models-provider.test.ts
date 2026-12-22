import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_AI_MODEL_SETTINGS } from "../../../../../foundation/ai/schema/model-settings";
import { i18n } from "../../../../../foundation/i18n/instance";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import {
  settingsLeaveCoordinatorKey,
  type SettingsLeaveCoordinator,
} from "../../../../../shared/contracts/settings-leave";
import AiModelEditor from "../../models/presentation/AiModelEditor.vue";
import AiConnectionModels from "../presentation/AiConnectionModels.vue";

// The editor looks the model spec up; this wiring test only asserts which provider it asks about.
vi.mock("../../../../../foundation/ai/model-spec", () => ({
  modelSpecQueryOptions: () => ({
    queryKey: ["ai", "model-spec"],
    queryFn: async () => ({ capabilities: [], image: null, video: null, provenance: "protocol" }),
    enabled: false,
  }),
}));

const KLING: ProviderDescriptor = {
  id: "kling",
  displayName: "Kling AI",
  defaultBaseUrl: "https://api.klingai.com",
  endpointPresets: [],
  capabilities: ["image-generation", "video-generation"],
  chatProtocol: null,
  isLocal: false,
  supportsModelListing: false,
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
    expect(editor.props("allowedCapabilities")).toEqual(["image-generation", "video-generation"]);
    wrapper.unmount();
  });
});
