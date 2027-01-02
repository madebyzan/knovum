import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { mount } from "@vue/test-utils";
import { onTestFinished, type Mock } from "vitest";

import { i18n } from "../../../foundation/i18n/instance";
import type { CompanionExtensionStatus } from "../../../shared/contracts/generated/settings/CompanionExtensionStatus";
import type { CreateGatewayClientRequest } from "../../../shared/contracts/generated/settings/CreateGatewayClientRequest";
import type { CreatePairingChallengeRequest } from "../../../shared/contracts/generated/settings/CreatePairingChallengeRequest";
import type { GatewayAuditEvent } from "../../../shared/contracts/generated/settings/GatewayAuditEvent";
import type { GatewayClient } from "../../../shared/contracts/generated/settings/GatewayClient";
import type { IssuedGatewayClient } from "../../../shared/contracts/generated/settings/IssuedGatewayClient";
import type { LocalGatewayChangeEvent } from "../../../shared/contracts/generated/settings/LocalGatewayChangeEvent";
import type { LocalGatewayStatus } from "../../../shared/contracts/generated/settings/LocalGatewayStatus";
import type { PairingChallenge } from "../../../shared/contracts/generated/settings/PairingChallenge";
import type { UpdateGatewayClientRequest } from "../../../shared/contracts/generated/settings/UpdateGatewayClientRequest";
import type { UpdateGatewaySettingsRequest } from "../../../shared/contracts/generated/settings/UpdateGatewaySettingsRequest";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import LocalGatewaySettingsPane from "../LocalGatewaySettingsPane.vue";

export interface GatewayOperationMocks {
  loadLocalGatewayStatus: Mock<() => Promise<LocalGatewayStatus>>;
  loadCompanionExtensionStatus: Mock<() => Promise<CompanionExtensionStatus>>;
  openCompanionExtensionDir: Mock<() => Promise<CompanionExtensionStatus>>;
  updateLocalGatewaySettings: Mock<(request: UpdateGatewaySettingsRequest) => Promise<LocalGatewayStatus>>;
  listGatewayClients: Mock<() => Promise<GatewayClient[]>>;
  createGatewayClient: Mock<(request: CreateGatewayClientRequest) => Promise<IssuedGatewayClient>>;
  updateGatewayClient: Mock<(request: UpdateGatewayClientRequest) => Promise<GatewayClient>>;
  rotateGatewayClientToken: Mock<(clientId: string) => Promise<IssuedGatewayClient>>;
  revokeGatewayClient: Mock<(clientId: string) => Promise<void>>;
  createGatewayPairingChallenge: Mock<(request: CreatePairingChallengeRequest) => Promise<PairingChallenge>>;
  loadGatewayPairingChallenge: Mock<() => Promise<PairingChallenge | null>>;
  cancelGatewayPairingChallenge: Mock<() => Promise<void>>;
  listGatewayAuditLog: Mock<(limit?: number) => Promise<GatewayAuditEvent[]>>;
  clearGatewayAuditLog: Mock<() => Promise<void>>;
  listSelectableGatewaySpaces: Mock<() => Promise<GatewaySpaceOption[]>>;
}

export function createGatewayStatus(overrides: Partial<LocalGatewayStatus> = {}): LocalGatewayStatus {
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

function createCompanionExtensionStatus(
  overrides: Partial<CompanionExtensionStatus> = {},
): CompanionExtensionStatus {
  return {
    version: "0.6.2",
    installDir: "/Users/test/Library/Application Support/com.zand.knovum/browser-extension",
    ready: true,
    ...overrides,
  };
}

export function createGatewayClientFixture(overrides: Partial<GatewayClient> = {}): GatewayClient {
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

export function resetGatewayOperationDefaults(operations: GatewayOperationMocks): void {
  operations.loadLocalGatewayStatus.mockResolvedValue(createGatewayStatus());
  operations.loadCompanionExtensionStatus.mockResolvedValue(createCompanionExtensionStatus());
  operations.openCompanionExtensionDir.mockResolvedValue(createCompanionExtensionStatus());
  operations.updateLocalGatewaySettings.mockResolvedValue(createGatewayStatus());
  operations.listGatewayClients.mockResolvedValue([createGatewayClientFixture()]);
  operations.loadGatewayPairingChallenge.mockResolvedValue(null);
  operations.listGatewayAuditLog.mockResolvedValue([]);
  operations.listSelectableGatewaySpaces.mockResolvedValue([
    { id: "space-inbox", kind: "inbox", title: "Inbox" },
    { id: "space-research", kind: "custom", title: "Research" },
  ]);
}

export function mountLocalGatewaySettingsPane() {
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

export type GatewayEventHandler = ((payload: LocalGatewayChangeEvent) => void) | undefined;
