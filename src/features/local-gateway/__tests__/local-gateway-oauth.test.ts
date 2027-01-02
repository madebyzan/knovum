import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { i18n } from "../../../foundation/i18n/instance";
import type { CompanionExtensionStatus } from "../../../shared/contracts/generated/settings/CompanionExtensionStatus";
import type { DecideCompanionApprovalRequest } from "../../../shared/contracts/generated/settings/DecideCompanionApprovalRequest";
import type { DecideOAuthAuthorizationRequest } from "../../../shared/contracts/generated/settings/DecideOAuthAuthorizationRequest";
import type { GatewayAuditEvent } from "../../../shared/contracts/generated/settings/GatewayAuditEvent";
import type { GatewayClient } from "../../../shared/contracts/generated/settings/GatewayClient";
import type { LocalGatewayChangeEvent } from "../../../shared/contracts/generated/settings/LocalGatewayChangeEvent";
import type { LocalGatewayStatus } from "../../../shared/contracts/generated/settings/LocalGatewayStatus";
import type { PairingChallenge } from "../../../shared/contracts/generated/settings/PairingChallenge";
import type { PendingCompanionApproval } from "../../../shared/contracts/generated/settings/PendingCompanionApproval";
import type { PendingOAuthAuthorization } from "../../../shared/contracts/generated/settings/PendingOAuthAuthorization";
import type * as LocalGatewayOperationsModule from "../local-gateway-operations";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import LocalGatewayApprovalHost from "../LocalGatewayApprovalHost.vue";
import LocalGatewaySettingsPane from "../LocalGatewaySettingsPane.vue";

const eventHandlers = vi.hoisted(() => {
  const listeners = new Set<(payload: LocalGatewayChangeEvent) => void>();
  return {
    listeners,
    onGatewayChange(payload: LocalGatewayChangeEvent) {
      for (const listener of listeners) listener(payload);
    },
  };
});

vi.mock("../../../foundation/ipc/listen-event", () => ({
  listenEvent: vi.fn<
    (_event: string, handler: (payload: LocalGatewayChangeEvent) => void) => Promise<() => void>
  >(async (_event, handler) => {
    eventHandlers.listeners.add(handler);
    return () => {
      eventHandlers.listeners.delete(handler);
    };
  }),
}));

const operations = vi.hoisted(() => ({
  loadLocalGatewayStatus: vi.fn<() => Promise<LocalGatewayStatus>>(),
  loadCompanionExtensionStatus: vi.fn<() => Promise<CompanionExtensionStatus>>(),
  openCompanionExtensionDir: vi.fn<() => Promise<CompanionExtensionStatus>>(),
  listGatewayClients: vi.fn<() => Promise<GatewayClient[]>>(),
  loadGatewayPairingChallenge: vi.fn<() => Promise<PairingChallenge | null>>(),
  listGatewayAuditLog: vi.fn<(limit?: number) => Promise<GatewayAuditEvent[]>>(),
  loadPendingOAuthAuthorization: vi.fn<() => Promise<PendingOAuthAuthorization | null>>(),
  decideOAuthAuthorization:
    vi.fn<(request: DecideOAuthAuthorizationRequest) => Promise<PendingOAuthAuthorization | null>>(),
  loadPendingCompanionApproval: vi.fn<() => Promise<PendingCompanionApproval | null>>(),
  decideCompanionApproval:
    vi.fn<(request: DecideCompanionApprovalRequest) => Promise<PendingCompanionApproval | null>>(),
  listSelectableGatewaySpaces: vi.fn<() => Promise<GatewaySpaceOption[]>>(),
}));

vi.mock("../local-gateway-operations", async (importOriginal) => {
  const actual = await importOriginal<typeof LocalGatewayOperationsModule>();
  return {
    ...actual,
    ...operations,
  };
});

function createPending(overrides: Partial<PendingOAuthAuthorization> = {}): PendingOAuthAuthorization {
  return {
    requestId: "req-1",
    clientName: "Terminal MCP Client",
    redirectUri: "http://127.0.0.1:49123/callback",
    suggestedAccessLevel: "capture",
    existingClientId: null,
    existingClientName: null,
    existingAllowedSpaceIds: null,
    expiresAt: Date.now() + 180_000,
    pendingCount: 1,
    ...overrides,
  };
}

function mountHost() {
  const wrapper = mount(LocalGatewayApprovalHost, {
    attachTo: document.body,
    global: {
      plugins: [i18n],
    },
  });
  onTestFinished(() => {
    wrapper.unmount();
  });
  return wrapper;
}

describe("LocalGatewayApprovalHost", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eventHandlers.listeners.clear();
    operations.loadPendingOAuthAuthorization.mockResolvedValue(null);
    operations.decideOAuthAuthorization.mockResolvedValue(null);
    operations.loadPendingCompanionApproval.mockResolvedValue(null);
    operations.decideCompanionApproval.mockResolvedValue(null);
    operations.listSelectableGatewaySpaces.mockResolvedValue([
      { id: "space-inbox", kind: "inbox", title: "Inbox" },
      { id: "space-research", kind: "custom", title: "Research" },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens on oauth_pending event, approves with edited name, and never sends a spurious deny", async () => {
    mountHost();
    await flushPromises();
    expect(document.body.querySelector('[data-testid="gateway-oauth-consent-dialog"]')).toBeNull();

    operations.loadPendingOAuthAuthorization.mockResolvedValue(createPending());
    eventHandlers.onGatewayChange?.({ kind: "oauth_pending", clientName: "Terminal MCP Client" });
    await flushPromises();

    expect(document.body.querySelector('[data-testid="gateway-oauth-redirect-uri"]')?.textContent).toContain(
      "http://127.0.0.1:49123/callback",
    );
    const input = document.body.querySelector<HTMLInputElement>('[data-testid="gateway-oauth-name-input"]')!;
    input.value = "My Scoped MCP Client";
    input.dispatchEvent(new Event("input"));
    await flushPromises();

    document.body.querySelector<HTMLButtonElement>('[data-testid="gateway-oauth-approve"]')!.click();
    await flushPromises();

    expect(operations.decideOAuthAuthorization).toHaveBeenCalledTimes(1);
    expect(operations.decideOAuthAuthorization).toHaveBeenCalledWith({
      requestId: "req-1",
      decision: {
        kind: "approve",
        name: "My Scoped MCP Client",
        accessLevel: "capture",
        allowedSpaceIds: null,
      },
    });
    expect(document.body.querySelector('[data-testid="gateway-oauth-consent-dialog"]')).toBeNull();
  });

  it("prefills existing client name on re-authorization and progresses queued requests on deny", async () => {
    const first = createPending({
      requestId: "req-a",
      existingClientId: "client-1",
      existingClientName: "Saved Client Label",
      existingAllowedSpaceIds: ["space-research"],
      pendingCount: 2,
    });
    const second = createPending({
      requestId: "req-b",
      clientName: "Second Client",
      pendingCount: 1,
    });
    operations.loadPendingOAuthAuthorization.mockResolvedValue(first);
    operations.decideOAuthAuthorization.mockResolvedValueOnce(second);

    mountHost();
    await flushPromises();

    expect(document.body.querySelector('[data-testid="gateway-oauth-queue-count"]')).not.toBeNull();
    const input = document.body.querySelector<HTMLInputElement>('[data-testid="gateway-oauth-name-input"]')!;
    expect(input.value).toBe("Saved Client Label");

    document.body.querySelector<HTMLButtonElement>('[data-testid="gateway-oauth-deny"]')!.click();
    await flushPromises();

    expect(operations.decideOAuthAuthorization).toHaveBeenCalledWith({
      requestId: "req-a",
      decision: { kind: "deny" },
    });
    expect(
      document.body.querySelector<HTMLInputElement>('[data-testid="gateway-oauth-name-input"]')?.value,
    ).toBe("Second Client");
  });

  it("refreshes without sending a spurious deny when the countdown expires", async () => {
    vi.useFakeTimers();
    const expiring = createPending({ requestId: "req-exp", expiresAt: Date.now() + 2_000 });
    operations.loadPendingOAuthAuthorization.mockResolvedValueOnce(expiring).mockResolvedValueOnce(null);

    mountHost();
    await flushPromises();
    expect(document.body.querySelector('[data-testid="gateway-oauth-consent-dialog"]')).not.toBeNull();

    await vi.advanceTimersByTimeAsync(2_500);
    await flushPromises();

    expect(operations.decideOAuthAuthorization).not.toHaveBeenCalled();
    expect(operations.loadPendingOAuthAuthorization).toHaveBeenCalledTimes(2);
    expect(document.body.querySelector('[data-testid="gateway-oauth-consent-dialog"]')).toBeNull();
  });

  it("renders OAuth clients in Local Access with OAuth badge, URL-only snippets, and live clients refresh", async () => {
    operations.loadLocalGatewayStatus.mockResolvedValue({
      enabled: true,
      running: true,
      port: 47821,
      boundPort: 47821,
      bridgeUrl: "http://127.0.0.1:47821/api/v1",
      mcpUrl: "http://127.0.0.1:47821/mcp",
      allowedExtensionIds: [],
      lastError: null,
    });
    operations.loadCompanionExtensionStatus.mockResolvedValue({
      version: "0.6.2",
      installDir: "/tmp/browser-extension",
      ready: true,
    });
    operations.listGatewayClients.mockResolvedValue([
      {
        id: "oauth-1",
        name: "CLI MCP Client",
        surface: "external_mcp",
        authMethod: "oauth",
        accessLevel: "capture",
        allowedSpaceIds: null,
        tokenPrefix: "oauth",
        enabled: true,
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
        lastUsedAt: null,
      },
    ]);
    operations.loadGatewayPairingChallenge.mockResolvedValue(null);
    operations.listGatewayAuditLog.mockResolvedValue([]);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = mount(LocalGatewaySettingsPane, {
      attachTo: document.body,
      global: {
        plugins: [i18n, [VueQueryPlugin, { queryClient }]],
        stubs: {
          CopyButton: { template: '<button data-testid="copy-stub" />' },
          UiSettingsHeaderActions: { template: "<div><slot /></div>" },
        },
      },
    });
    onTestFinished(() => {
      wrapper.unmount();
      queryClient.clear();
    });
    await flushPromises();

    expect(wrapper.find('[data-testid="gateway-client-oauth-badge"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="gateway-copy-oauth-config"]').exists()).toBe(true);

    await wrapper.get('[data-testid="gateway-client-menu-oauth-1"]').trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    document.body.querySelector<HTMLElement>('[role="menuitem"]')!.click();
    await flushPromises();
    const snippet = document.body.querySelector('[data-testid="gateway-snippet-code"]')?.textContent ?? "";
    expect(snippet).toContain("http://127.0.0.1:47821/mcp");
    expect(snippet).not.toContain("Authorization");

    eventHandlers.onGatewayChange?.({ kind: "clients", clientName: "CLI MCP Client" });
    await flushPromises();
    expect(operations.listGatewayClients.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
