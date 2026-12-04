import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ProviderModelOption } from "../../../../../../shared/contracts/generated/ai/ProviderModelOption";

const mocks = vi.hoisted(() => ({
  fetchProviderModels: vi.fn<(connectionId: string) => Promise<ProviderModelOption[]>>(),
}));

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../../../../../../foundation/ai/providers", () => ({
  fetchProviderModels: mocks.fetchProviderModels,
}));

import AiModelIdentifierField from "../AiModelIdentifierField.vue";

function mountField(props: Partial<InstanceType<typeof AiModelIdentifierField>["$props"]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return mount(AiModelIdentifierField, {
    props: {
      modelValue: "",
      connectionId: "conn-1",
      connectionBaseUrl: "https://maas.qianwenaiapi.com/compatible-mode/v1/",
      supportsModelListing: true,
      ...props,
    },
    global: {
      plugins: [[VueQueryPlugin, { queryClient: client }]],
      stubs: {
        PopoverPortal: { template: "<div><slot /></div>" },
      },
    },
  });
}

describe("AiModelIdentifierField", () => {
  beforeEach(() => {
    mocks.fetchProviderModels.mockReset();
  });

  it("fetches models from the connection, filters by input, and selects an option", async () => {
    mocks.fetchProviderModels.mockResolvedValue([
      { id: "qwen3.8-max", displayName: "Qwen 3.8 Max" },
      { id: "wan2.7-image-pro" },
    ]);
    const wrapper = mountField();

    const fetchButton = wrapper.get('button[aria-label="settings.ai.models.fetchModels"]');
    await fetchButton.trigger("click");
    await flushPromises();

    expect(mocks.fetchProviderModels).toHaveBeenCalledExactlyOnceWith("conn-1");
    expect(wrapper.text()).toContain("qwen3.8-max");
    expect(wrapper.text()).toContain("wan2.7-image-pro");

    await wrapper.get("input").setValue("wan2.7");
    await flushPromises();
    expect(wrapper.text()).not.toContain("qwen3.8-max");
    expect(wrapper.text()).toContain("wan2.7-image-pro");

    const optionButton = wrapper.findAll("button").find((item) => item.text().includes("wan2.7-image-pro"));
    expect(optionButton).toBeDefined();
    await optionButton!.trigger("click");
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["wan2.7-image-pro"]);
    expect(wrapper.emitted("select")?.at(-1)).toEqual([{ id: "wan2.7-image-pro" }]);
    wrapper.unmount();
  });

  it("opens an existing identifier with every available model", async () => {
    mocks.fetchProviderModels.mockResolvedValue([{ id: "qwen-image-3.0-pro" }, { id: "qwen3.8-max" }]);
    const wrapper = mountField({ modelValue: "qwen-image-3.0-pro" });

    await wrapper.get('button[aria-label="settings.ai.models.selectModel"]').trigger("click");
    await flushPromises();

    expect(wrapper.text()).toContain("qwen-image-3.0-pro");
    expect(wrapper.text()).toContain("qwen3.8-max");
    wrapper.unmount();
  });

  it("hides model-listing actions when the provider does not support listing", () => {
    const wrapper = mountField({ supportsModelListing: false });
    expect(wrapper.find('button[aria-label="settings.ai.models.fetchModels"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="settings.ai.models.selectModel"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("closes the dropdown and renders a dismissible inline callout when fetching fails", async () => {
    mocks.fetchProviderModels.mockRejectedValue(new Error("HTTP 403: IP access denied"));
    const wrapper = mountField();

    await wrapper.get('button[aria-label="settings.ai.models.fetchModels"]').trigger("click");
    await flushPromises();

    const alert = wrapper.get('[role="alert"]');
    expect(alert.text()).toContain("HTTP 403: IP access denied");
    await alert.get('button[aria-label="common.close"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    wrapper.unmount();
  });
});
