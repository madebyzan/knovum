import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";

import ExternalAgentsSettingsPane from "../ExternalAgentsSettingsPane.vue";

const calls = vi.hoisted(() => ({
  loadAi: vi.fn<() => Promise<void>>(),
  enableExternalAgent: vi.fn<() => Promise<void>>(),
  disableExternalAgent: vi.fn<() => Promise<void>>(),
  setBuiltinAgentApprovalMode: vi.fn<() => Promise<void>>(),
  updateExternalAgent: vi.fn<() => Promise<void>>(),
  syncRemoteRegistry: vi.fn<() => Promise<{ status: string }>>(),
  refetchDescriptors: vi.fn<() => Promise<void>>(),
  refreshInstallations: vi.fn<() => Promise<{ error?: Error }>>(),
}));
vi.mock("../../../../shared/ui/toast", () => ({
  toast: {
    success: vi.fn<(msg: string) => void>(),
    error: vi.fn<(msg: string) => void>(),
    info: vi.fn<(msg: string) => void>(),
  },
}));
vi.mock("../../../../foundation/ai/remote-registry", () => ({
  syncRemoteRegistry: calls.syncRemoteRegistry,
}));
vi.mock("../../ai/execution-settings", () => ({
  enableExternalAgent: calls.enableExternalAgent,
  disableExternalAgent: calls.disableExternalAgent,
  setBuiltinAgentApprovalMode: calls.setBuiltinAgentApprovalMode,
  updateExternalAgent: calls.updateExternalAgent,
}));
vi.mock("../../../../foundation/ai/ai-settings-store", () => ({ useAiSettingsStore: () => aiStore }));
vi.mock("../../../../foundation/ai/use-execution-catalog-query", () => ({
  useExecutionCatalogQuery: () => catalog,
}));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const loadError = ref<Error>();
const aiStore = reactive({
  settings: ref({
    builtinAgent: { approvalMode: "workspace_auto" },
    desktopAgents: [
      {
        kind: "claude_code",
        enabled: true,
        deliverables: [],
        approvalMode: "workspace_auto",
      },
    ],
  }),
  ready: ref(true),
  loadError,
  saveError: ref(),
  ensureLoaded: calls.loadAi,
});
const catalog = {
  data: ref({
    agents: [
      {
        kind: "claude_code",
        displayName: "Claude Code",
        executableNames: ["claude"],
        help: {
          connection: "executable_cli",
          documentationUrl: "https://example.com",
          setupUrl: "https://example.com/setup",
        },
      },
      {
        kind: "codex",
        displayName: "Codex",
        executableNames: ["codex"],
        help: {
          connection: "executable_cli",
          documentationUrl: "https://example.com",
          setupUrl: "https://example.com/setup",
        },
      },
    ],
    installations: [
      {
        kind: "claude_code",
        detected: true,
        executablePath: "/usr/local/bin/claude",
        sandboxStatus: { status: "enforced", backend: "macos-seatbelt" },
      },
      {
        kind: "codex",
        detected: true,
        executablePath: "/usr/local/bin/codex",
        sandboxStatus: { status: "enforced", backend: "macos-seatbelt" },
      },
    ],
  }),
  installationFetching: ref(false),
  descriptorPending: ref(false),
  descriptorError: ref(),
  installationError: ref(),
  refetchDescriptors: calls.refetchDescriptors,
  refreshInstallations: calls.refreshInstallations,
};
const global = {
  stubs: {
    UiSettingsHeaderActions: { template: "<div><slot /></div>" },
    UiSettingsSection: { template: '<section data-testid="agent-settings"><slot /></section>' },
    SettingsLoadFailure: { template: '<div data-testid="settings-failure" />' },
  },
};

describe("desktop Agent settings ownership", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadError.value = undefined;
    calls.loadAi.mockResolvedValue();
    calls.enableExternalAgent.mockResolvedValue();
    calls.disableExternalAgent.mockResolvedValue();
    calls.syncRemoteRegistry.mockResolvedValue({ status: "updated" });
    calls.refetchDescriptors.mockResolvedValue();
    calls.refreshInstallations.mockResolvedValue({});
  });
  it("renders once the owning AI settings are ready", async () => {
    const wrapper = mount(ExternalAgentsSettingsPane, { global });
    await flushPromises();
    expect(wrapper.find('[data-testid="agent-settings"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="settings-failure"]').exists()).toBe(false);
    expect(calls.loadAi).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it("still surfaces the owning AI settings failure", async () => {
    loadError.value = new Error("AI preferences are malformed");
    const wrapper = mount(ExternalAgentsSettingsPane, { global });
    await flushPromises();
    expect(wrapper.find('[data-testid="settings-failure"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="agent-settings"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it("disables an enabled Agent through disableExternalAgent", async () => {
    const wrapper = mount(ExternalAgentsSettingsPane, { global });
    await flushPromises();
    const toggleButton = wrapper
      .findAll('button[role="switch"]')
      .find((btn) => btn.attributes("aria-label") === "settings.agents.disable");
    expect(toggleButton?.exists()).toBe(true);
    await toggleButton!.trigger("click");
    await flushPromises();
    expect(calls.disableExternalAgent).toHaveBeenCalledWith("claude_code");
    expect(calls.enableExternalAgent).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it("enables an unavailable Agent through enableExternalAgent", async () => {
    const wrapper = mount(ExternalAgentsSettingsPane, { global });
    await flushPromises();
    const toggleButton = wrapper
      .findAll('button[role="switch"]')
      .find((btn) => btn.attributes("aria-label") === "settings.agents.enable");
    expect(toggleButton?.exists()).toBe(true);
    await toggleButton!.trigger("click");
    await flushPromises();
    expect(calls.enableExternalAgent).toHaveBeenCalledWith("codex");
    expect(calls.disableExternalAgent).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it("shows an actionable offline catalog state with sync retry when no external agents are loaded", async () => {
    const previousAgents = catalog.data.value.agents;
    catalog.data.value = { ...catalog.data.value, agents: [] };
    try {
      const wrapper = mount(ExternalAgentsSettingsPane, { global });
      await flushPromises();
      expect(wrapper.find('[data-testid="agents-registry-empty"]').exists()).toBe(true);
      await wrapper.get('[data-testid="agents-registry-sync-trigger"]').trigger("click");
      await flushPromises();
      expect(calls.syncRemoteRegistry).toHaveBeenCalledOnce();
      expect(calls.refetchDescriptors).toHaveBeenCalledOnce();
      wrapper.unmount();
    } finally {
      catalog.data.value = { ...catalog.data.value, agents: previousAgents };
    }
  });
});
