import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, onTestFinished } from "vitest";

import { i18n } from "../../../../foundation/i18n/instance";
import GatewayClientSnippets from "../presentation/GatewayClientSnippets.vue";

describe("GatewayClientSnippets", () => {
  it("switches Local Bridge view between connection parameters and interactive API reference", async () => {
    const wrapper = mount(GatewayClientSnippets, {
      props: {
        surface: "local_bridge",
        token: "knv_gw_sampletoken",
        mcpUrl: "http://127.0.0.1:47821/mcp",
        bridgeUrl: "http://127.0.0.1:47821/api/v1",
        gatewayRunning: true,
      },
      global: {
        plugins: [i18n],
        stubs: {
          UiCopyButton: { template: '<button data-testid="copy-stub" />' },
        },
      },
    });
    onTestFinished(() => wrapper.unmount());

    expect(wrapper.get('[data-testid="gateway-connection-parameters"]').text()).toContain(
      "http://127.0.0.1:47821/api/v1",
    );

    await wrapper.get('[data-testid="gateway-bridge-tab-endpoints"]').trigger("mousedown", { button: 0 });
    await flushPromises();

    const reference = wrapper.get('[data-testid="gateway-bridge-api-reference"]');
    expect(reference.text()).toContain("/captures");
    expect(reference.text()).toContain("/matches");
    expect(reference.text()).toContain('"type": "webpage"');

    await wrapper.get('[data-testid="gateway-bridge-endpoint-matches"]').trigger("click");
    await flushPromises();
    expect(reference.text()).toContain("Key excerpt or query");
  });
});
