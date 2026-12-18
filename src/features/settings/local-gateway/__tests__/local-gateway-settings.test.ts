import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { i18n } from "../../../../foundation/i18n/instance";
import type { CreateGatewayClientRequest } from "../../../../shared/contracts/generated/settings/CreateGatewayClientRequest";
import type { CreatePairingChallengeRequest } from "../../../../shared/contracts/generated/settings/CreatePairingChallengeRequest";
import type { GatewayAuditEvent } from "../../../../shared/contracts/generated/settings/GatewayAuditEvent";
import type { GatewayClient } from "../../../../shared/contracts/generated/settings/GatewayClient";
import type { IssuedGatewayClient } from "../../../../shared/contracts/generated/settings/IssuedGatewayClient";
import type { LocalGatewayChangeEvent } from "../../../../shared/contracts/generated/settings/LocalGatewayChangeEvent";
import type { LocalGatewayStatus } from "../../../../shared/contracts/generated/settings/LocalGatewayStatus";
import type { PairingChallenge } from "../../../../shared/contracts/generated/settings/PairingChallenge";
import type { UpdateGatewayClientRequest } from "../../../../shared/contracts/generated/settings/UpdateGatewayClientRequest";
import type { UpdateGatewaySettingsRequest } from "../../../../shared/contracts/generated/settings/UpdateGatewaySettingsRequest";
import type * as LocalGatewayOperationsModule from "../local-gateway-operations";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import LocalGatewaySettingsPane from "../LocalGatewaySettingsPane.vue";

const eventHandlers = vi.hoisted(() => ({
  onGatewayChange: undefined as ((payload: LocalGatewayChangeEvent) => void) | undefined,
}));

vi.mock("../../../../foundation/ipc/listen-event", () => ({
  listenEvent: vi.fn<
    (_event: string, handler: (payload: LocalGatewayChangeEvent) => void) => Promise<() => void>
  >(async (_event, handler) => {
    eventHandlers.onGatewayChange = handler;
    return () => {
      eventHandlers.onGatewayChange = undefined;
    };
  }),
}));

const operations = vi.hoisted(() => ({
  loadLocalGatewayStatus: vi.fn<() => Promise<LocalGatewayStatus>>(),
  updateLocalGatewaySettings: vi.fn<(request: UpdateGatewaySettingsRequest) => Promise<LocalGatewayStatus>>(),
  listGatewayClients: vi.fn<() => Promise<GatewayClient[]>>(),
  createGatewayClient: vi.fn<(request: CreateGatewayClientRequest) => Promise<IssuedGatewayClient>>(),
  updateGatewayClient: vi.fn<(request: UpdateGatewayClientRequest) => Promise<GatewayClient>>(),
  rotateGatewayClientToken: vi.fn<(clientId: string) => Promise<IssuedGatewayClient>>(),
  revokeGatewayClient: vi.fn<(clientId: string) => Promise<void>>(),
  createGatewayPairingChallenge:
    vi.fn<(request: CreatePairingChallengeRequest) => Promise<PairingChallenge>>(),
  loadGatewayPairingChallenge: vi.fn<() => Promise<PairingChallenge | null>>(),
  cancelGatewayPairingChallenge: vi.fn<() => Promise<void>>(),
  listGatewayAuditLog: vi.fn<(limit?: number) => Promise<GatewayAuditEvent[]>>(),
  clearGatewayAuditLog: vi.fn<() => Promise<void>>(),
  listSelectableGatewaySpaces: vi.fn<() => Promise<GatewaySpaceOption[]>>(),
}));

vi.mock("../local-gateway-operations", async (importOriginal) => {
  const actual = await importOriginal<typeof LocalGatewayOperationsModule>();
  return {
    ...actual,
    ...operations,
  };
});

function createStatus(overrides: Partial<LocalGatewayStatus> = {}): LocalGatewayStatus {
  return {
    enabled: true,
    running: true,
    port: 47821,
    boundPort: 47821,
    bridgeUrl: "http://127.0.0.1:47821/api/v1",
    mcpUrl: "http://127.0.0.1:47821/mcp",
    allowedExtensionIds: ["knovumext123"],
    lastError: null,
    ...overrides,
  };
}

function createClient(overrides: Partial<GatewayClient> = {}): GatewayClient {
  return {
    id: "client-1",
    name: "Cursor IDE",
    surface: "external_mcp",
    authMethod: "static_token",
    accessLevel: "read_write",
    allowedSpaceIds: null,
    tokenPrefix: "knv_gw_abcdef12",
    enabled: true,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    lastUsedAt: null,
    ...overrides,
  };
}

function mountPane() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = mount(LocalGatewaySettingsPane, {
    attachTo: document.body,
    global: {
      plugins: [i18n, [VueQueryPlugin, { queryClient }]],
      stubs: {
        CopyButton: { template: '<button data-testid="copy-stub" />' },
        UiSettingsHeaderActions: { template: '<div data-testid="header-actions-stub"><slot /></div>' },
      },
    },
  });
  onTestFinished(() => {
    wrapper.unmount();
    queryClient.clear();
  });
  return wrapper;
}

describe("LocalGatewaySettingsPane", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eventHandlers.onGatewayChange = undefined;
    operations.loadLocalGatewayStatus.mockResolvedValue(createStatus());
    operations.updateLocalGatewaySettings.mockResolvedValue(createStatus());
    operations.listGatewayClients.mockResolvedValue([createClient()]);
    operations.loadGatewayPairingChallenge.mockResolvedValue(null);
    operations.listGatewayAuditLog.mockResolvedValue([]);
    operations.listSelectableGatewaySpaces.mockResolvedValue([
      { id: "space-inbox", kind: "inbox", title: "Inbox" },
      { id: "space-research", kind: "custom", title: "Research" },
    ]);
  });

  it("renders running endpoints, validates ports & extension IDs inline, and saves valid allowlist additions", async () => {
    const wrapper = mountPane();
    await flushPromises();

    expect(wrapper.get('[data-testid="gateway-mcp-url"]').text()).toBe("http://127.0.0.1:47821/mcp");
    expect(wrapper.get('[data-testid="gateway-bridge-url"]').text()).toBe("http://127.0.0.1:47821/api/v1");
    expect(wrapper.find('[data-testid="gateway-client-row-client-1"]').exists()).toBe(true);

    // Invalid port shows inline error and disables save.
    await wrapper.get('[data-testid="gateway-port-input"]').setValue("80");
    await flushPromises();
    expect(wrapper.find('[data-testid="gateway-port-error"]').exists()).toBe(true);
    expect((wrapper.get('[data-testid="gateway-port-save"]').element as HTMLButtonElement).disabled).toBe(
      true,
    );

    // Invalid extension ID shows inline error without calling IPC.
    const extInput = wrapper.get('[data-testid="gateway-extension-id-input"]');
    await extInput.setValue("chrome-extension://bad/");
    await wrapper.get('[data-testid="gateway-extension-id-add"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="gateway-extension-id-error"]').exists()).toBe(true);
    expect(operations.updateLocalGatewaySettings).not.toHaveBeenCalled();

    // Valid extension ID submits cleanly.
    await extInput.setValue("firefox-ext-999");
    await wrapper.get('[data-testid="gateway-extension-id-add"]').trigger("click");
    await flushPromises();
    expect(operations.updateLocalGatewaySettings).toHaveBeenCalledWith({
      enabled: true,
      port: 47821,
      allowedExtensionIds: ["knovumext123", "firefox-ext-999"],
    });
  });

  it("renders load failure state with retry when status fails to load", async () => {
    operations.loadLocalGatewayStatus.mockRejectedValueOnce(new Error("database unavailable"));
    const wrapper = mountPane();
    await flushPromises();

    expect(wrapper.find('[data-testid="gateway-load-retry"]').exists()).toBe(true);
    operations.loadLocalGatewayStatus.mockResolvedValueOnce(createStatus());
    await wrapper.get('[data-testid="gateway-load-retry"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[data-testid="gateway-mcp-url"]').exists()).toBe(true);
  });

  it("disables pairing when gateway is stopped and offers retry when port binding fails", async () => {
    operations.loadLocalGatewayStatus.mockResolvedValue(
      createStatus({
        enabled: true,
        running: false,
        boundPort: null,
        bridgeUrl: null,
        mcpUrl: null,
        lastError: "gateway-port-bind-failed: port in use",
      }),
    );
    const wrapper = mountPane();
    await flushPromises();

    expect((wrapper.get('[data-testid="gateway-open-pairing"]').element as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(wrapper.find('[data-testid="gateway-bind-error"]').exists()).toBe(true);
    await wrapper.get('[data-testid="gateway-bind-retry"]').trigger("click");
    await flushPromises();

    expect(operations.updateLocalGatewaySettings).toHaveBeenCalledWith({
      enabled: true,
      port: 47821,
      allowedExtensionIds: ["knovumext123"],
    });
  });

  it("creates a client, reveals the one-time token, and allows re-opening setup snippets for existing clients", async () => {
    operations.createGatewayClient.mockResolvedValue({
      client: createClient({ id: "client-2", name: "Claude Code" }),
      token: "knv_gw_issued_once_secret",
    });

    const wrapper = mountPane();
    await flushPromises();

    await wrapper.get('[data-testid="gateway-create-client"]').trigger("click");
    await flushPromises();

    const nameInput = document.body.querySelector<HTMLInputElement>(
      '[data-testid="gateway-client-name-input"]',
    );
    expect(nameInput).not.toBeNull();
    nameInput!.value = "Claude Code";
    nameInput!.dispatchEvent(new Event("input", { bubbles: true }));
    await flushPromises();

    document.body.querySelector<HTMLButtonElement>('[data-testid="gateway-client-submit"]')!.click();
    await flushPromises();

    expect(document.body.querySelector('[data-testid="gateway-issued-token"]')?.textContent?.trim()).toBe(
      "knv_gw_issued_once_secret",
    );

    document.body.querySelector<HTMLButtonElement>('[data-testid="gateway-token-done"]')!.click();
    await flushPromises();

    // Open setup snippets for existing client without rotating token.
    await wrapper.get('[data-testid="gateway-client-snippets-client-1"]').trigger("click");
    await flushPromises();
    expect(document.body.querySelector('[data-testid="gateway-snippet-code"]')?.textContent).toContain(
      "YOUR_KNOVUM_TOKEN",
    );
  });

  it("generates a pairing code and reacts live when pairing completes via gateway event", async () => {
    operations.createGatewayPairingChallenge.mockResolvedValue({
      code: "ABCD-EFGH",
      label: "Browser Companion",
      accessLevel: "capture",
      allowedSpaceIds: null,
      expiresAt: Date.now() + 180_000,
    });

    const wrapper = mountPane();
    await flushPromises();

    await wrapper.get('[data-testid="gateway-open-pairing"]').trigger("click");
    await flushPromises();

    document.body.querySelector<HTMLButtonElement>('[data-testid="gateway-pairing-generate"]')!.click();
    await flushPromises();

    expect(document.body.querySelector('[data-testid="gateway-pairing-code"]')?.textContent?.trim()).toBe(
      "ABCD-EFGH",
    );

    // Simulate live pairing completion emitted by Rust /api/v1/pair.
    eventHandlers.onGatewayChange?.({ kind: "pairing", clientName: "Browser Companion" });
    await flushPromises();

    expect(document.body.querySelector('[data-testid="gateway-pairing-success"]')).not.toBeNull();
  });

  it("renders localized audit entries with resolved Space names", async () => {
    operations.listGatewayAuditLog.mockResolvedValue([
      {
        id: "audit-1",
        clientId: "client-1",
        clientName: "Cursor IDE",
        surface: "external_mcp",
        operation: "capture",
        spaceId: "space-research",
        outcome: "deduplicated",
        summary: "Existing Article",
        createdAt: 1_700_000_000_000,
      },
    ]);

    const wrapper = mountPane();
    await flushPromises();

    await wrapper.get('[data-testid="gateway-tab-audit"]').trigger("mousedown", { button: 0 });
    await flushPromises();

    const row = wrapper.get('[data-testid="gateway-audit-row"]');
    expect(row.text()).toContain("Cursor IDE");
    expect(row.text()).toContain("Research");
    expect(row.text()).toContain("Existing Article");
  });
});
