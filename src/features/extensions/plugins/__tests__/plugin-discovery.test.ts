import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";

import { i18n } from "../../../../foundation/i18n/instance";
import PluginDiscovery from "../presentation/PluginDiscovery.vue";

const invoke = vi.hoisted(() => vi.fn<(command: string) => Promise<unknown>>());
vi.mock("../../../../foundation/ipc/invoke-command", () => ({ invokeCommand: invoke }));
const source = { type: "bundled", name: "evidence-research" };
const releases = [
  { publisherId: "knovum", name: "evidence-research", description: "Evidence research", source },
  {
    publisherId: "knovum",
    name: "custom-preview",
    description: "Custom preview",
    source: { type: "bundled", name: "custom-preview" },
  },
];
let wrapper: ReturnType<typeof mount>;
let client: QueryClient;
afterEach(() => {
  wrapper.unmount();
  client.clear();
});

it("offers bundled installation with publication identity and routes installed releases to inspection", async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  invoke.mockImplementation(async (command) => {
    if (command === "plugin:extensions|search_plugins")
      return [
        {
          id: "knovum-bundled",
          name: "knovum",
          displayName: "Knovum",
          source: { type: "bundled" },
          releases,
        },
      ];
    if (command === "plugin:extensions|list_plugin_installations")
      return [{ id: "study", source, publication: null }];
    throw new Error(`Unexpected command: ${command}`);
  });
  wrapper = mount(PluginDiscovery, {
    props: { busy: false, search: "" },
    global: { plugins: [i18n, [VueQueryPlugin, { queryClient: client }]] },
  });
  await flushPromises();
  expect(wrapper.find('[data-testid="preview-plugin-evidence-research"]').exists()).toBe(false);
  await wrapper.get('[data-testid="installed-plugin-evidence-research"]').trigger("click");
  expect(wrapper.emitted("navigate")).toEqual([["study"]]);
  await wrapper.get('[data-testid="preview-plugin-custom-preview"]').trigger("click");
  expect(wrapper.emitted("inspect")).toEqual([
    [
      { type: "bundled", name: "custom-preview" },
      { marketplaceId: "knovum-bundled", publisherId: "knovum", pluginName: "custom-preview" },
    ],
  ]);
  await wrapper.setProps({ search: "missing" });
  expect(wrapper.find('[data-testid="preview-plugin-custom-preview"]').exists()).toBe(false);
});
