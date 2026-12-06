import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";

import { i18n } from "../../../foundation/i18n/instance";
import { settingsLeaveCoordinatorKey } from "../../../shared/contracts/settings-leave";
import ConnectorsSettings from "../integrations/presentation/ConnectorsSettings.vue";
import PluginConnectorInspection from "../integrations/presentation/PluginConnectorInspection.vue";

const invoke = vi.hoisted(() => vi.fn<(command: string) => Promise<unknown>>());
vi.mock("../../../foundation/ipc/invoke-command", () => ({ invokeCommand: invoke }));

const pluginConnector = {
  id: "github",
  revision: "one",
  name: "GitHub",
  description: "Repository knowledge",
  pluginId: "github",
  componentName: "github",
  endpoint: {
    type: "streamable_http",
    url: "https://api.githubcopilot.com/mcp/",
    headers: {},
    allowLocalNetwork: false,
  },
  authorization: { type: "bearer" },
};
const rawPluginConnector = {
  ...pluginConnector,
  id: "protocol",
  name: "Protocol",
  componentName: "raw-mcp",
};
const customConnector = {
  ...pluginConnector,
  id: "custom",
  name: "Local MCP",
  pluginId: null,
  componentName: null,
};
const pluginConnection = {
  id: "packaged",
  revision: "one",
  name: "GitHub",
  connectorId: "github",
  enabled: true,
  tools: [],
};
const customConnection = {
  id: "custom-conn",
  revision: "one",
  name: "Local MCP",
  connectorId: "custom",
  enabled: true,
  tools: [],
};
const plugin = {
  id: "github",
  enabled: true,
  source: { type: "bundled", name: "github" },
  revision: {
    components: [{ name: "github", kind: "app", description: null, supported: true, diagnostic: null }],
    manifest: { name: "github" },
    connectors: [
      {
        componentName: "github",
        configuration: { type: "streamable-http", url: pluginConnector.endpoint.url },
      },
    ],
  },
};

let wrapper: ReturnType<typeof mount>;
let client: QueryClient;

afterEach(() => {
  wrapper.unmount();
  client.clear();
});

async function render(connectorId?: string) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  invoke.mockImplementation(async (command) => {
    switch (command) {
      case "plugin:extensions|list_connector_definitions":
        return [pluginConnector, rawPluginConnector, customConnector];
      case "plugin:extensions|list_mcp_connections":
        return [pluginConnection, customConnection];
      case "plugin:extensions|list_plugin_installations":
        return [plugin];
      case "plugin:extensions|list_connector_accounts":
        return [];
      case "plugin:extensions|get_availability":
        return {
          plugins: [plugin],
          connections: [customConnection],
          skills: [],
          connectors: [pluginConnector, rawPluginConnector, customConnector],
          diagnostics: [],
          defaultSelection: { pluginIds: [], skillIds: [], connections: [] },
        };
      default:
        throw new Error(`Unexpected command: ${command}`);
    }
  });
  wrapper = mount(ConnectorsSettings, {
    props: { search: "", ...(connectorId ? { connectorId } : {}) },
    global: {
      plugins: [i18n, [VueQueryPlugin, { queryClient: client }]],
      provide: { [settingsLeaveCoordinatorKey as symbol]: { register: () => () => {} } },
      stubs: { UiSettingsHeaderActions: { template: "<div><slot /></div>" } },
    },
  });
  await flushPromises();
}

it("lists plugin-provided connectors and custom MCP servers together with clear ownership", async () => {
  await render();
  expect(wrapper.find('[data-testid="connector-item-github"]').exists()).toBe(true);
  expect(wrapper.find('[data-testid="connector-item-protocol"]').exists()).toBe(true);
  expect(wrapper.find('[data-testid="mcp-server-custom-conn"]').exists()).toBe(true);
  // Only the standalone custom MCP connection has its own toggle switch; plugin connectors follow plugin state.
  expect(wrapper.findAll('[role="switch"]')).toHaveLength(1);

  await wrapper.get('[data-testid="connector-item-github"] button').trigger("click");
  expect(wrapper.emitted("navigate")?.at(-1)).toEqual([{ tab: "connectors", connectorId: "github" }]);

  await wrapper.get('[data-testid="mcp-server-custom-conn"] button').trigger("click");
  expect(wrapper.emitted("navigate")?.at(-1)).toEqual([{ tab: "connectors", id: "custom-conn" }]);

  await wrapper.get('[data-testid="add-mcp-server"]').trigger("click");
  expect(wrapper.emitted("navigate")?.at(-1)).toEqual([{ tab: "connectors", action: "create" }]);
});

it("inspects a plugin connector in one unified view without a custom endpoint form or component switch", async () => {
  await render("github");
  expect(wrapper.findComponent(PluginConnectorInspection).exists()).toBe(true);
  expect(wrapper.find('[data-testid="connect-connector"]').exists()).toBe(true);
  expect(wrapper.find('[data-testid="select-connector-account"]').exists()).toBe(false);
  expect(wrapper.find('[data-testid="check-mcp-connection"]').exists()).toBe(true);
  expect(wrapper.find('[data-testid="plugin-connector-configuration"]').exists()).toBe(false);
  expect(wrapper.find('[role="switch"]').exists()).toBe(false);
  expect(wrapper.find('[data-testid="add-mcp-server"]').exists()).toBe(false);
  await wrapper.get('[data-testid="extension-back"]').trigger("click");
  expect(wrapper.emitted("navigate")?.at(-1)).toEqual([{ tab: "connectors" }]);
});
