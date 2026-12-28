import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_AI_MODEL_SETTINGS } from "../../../../../foundation/ai/schema/model-settings";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type * as ProvidersModule from "../../providers";
import AiConnectionConfiguration from "../presentation/AiConnectionConfiguration.vue";

const probeMock = vi.hoisted(() => ({
  probe: vi.fn<() => Promise<{ reachable: boolean; latencyMs: number; modelCount: number }>>(),
}));

vi.mock("../../providers", async (importOriginal) => {
  const actual = await importOriginal<typeof ProvidersModule>();
  return {
    ...actual,
    probeProviderConnection: probeMock.probe,
  };
});
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const provider: ProviderDescriptor = {
  id: "openai",
  displayName: "OpenAI",
  logoUrl: null,
  logoMonochrome: false,
  defaultBaseUrl: "https://api.openai.com/v1",
  endpointPresets: [],
  supportedModelKinds: ["chat"],
  chatProtocol: "openai_responses",
  isLocal: false,
  isManaged: false,
  supportsModelListing: true,
};

const connection: AiConnectionSettings = {
  id: "conn-1",
  name: "OpenAI",
  provider: "openai",
  baseUrl: "https://api.openai.com/v1",
  enabled: true,
  models: [],
};

describe("AiConnectionConfiguration probe state invalidation", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    probeMock.probe.mockReset();
  });

  it("clears probeReceipt when baseUrl or credentialRevision changes", async () => {
    probeMock.probe.mockResolvedValueOnce({ reachable: true, latencyMs: 42, modelCount: 3 });

    const wrapper = mount(AiConnectionConfiguration, {
      props: {
        connection: { ...connection },
        allConnections: [{ ...connection }],
        provider,
        providers: [provider],
        expanded: true,
        busy: false,
        defaults: DEFAULT_AI_MODEL_SETTINGS.defaults,
        credentialRevision: 0,
      },
      global: { stubs: { AiConnectionModels: true } },
    });

    await wrapper.get('[data-testid="connection-probe-trigger"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="connection-probe-success"]').exists()).toBe(true);

    // Changing baseUrl must invalidate the stale green verification badge
    await wrapper.setProps({
      connection: { ...connection, baseUrl: "https://proxy.example.test/v1" },
    });
    await flushPromises();
    expect(wrapper.find('[data-testid="connection-probe-success"]').exists()).toBe(false);

    // Probe again -> fails -> error shown
    probeMock.probe.mockRejectedValueOnce(new Error("Unauthorized"));
    await wrapper.get('[data-testid="connection-probe-trigger"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="connection-probe-error"]').exists()).toBe(true);

    // Updating credentials (credentialRevision bumped) clears stale probeError
    await wrapper.setProps({ credentialRevision: 1 });
    await flushPromises();
    expect(wrapper.find('[data-testid="connection-probe-error"]').exists()).toBe(false);
    wrapper.unmount();
  });
});
