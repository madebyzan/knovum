import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import { deferred } from "../../../shared/__tests__/support/deferred";
import type { LocalGatewayChangeEvent } from "../../../shared/contracts/generated/settings/LocalGatewayChangeEvent";
import type { LocalGatewayStatus } from "../../../shared/contracts/generated/settings/LocalGatewayStatus";
import type * as LocalGatewayOperationsModule from "../local-gateway-operations";

const mocks = vi.hoisted(() => ({
  listenEvent:
    vi.fn<(_event: string, handler: (payload: LocalGatewayChangeEvent) => void) => Promise<() => void>>(),
  logDesktopError: vi.fn<(message: string) => Promise<void>>(),
  loadLocalGatewayStatus: vi.fn<() => Promise<LocalGatewayStatus>>(),
  loadCompanionExtensionStatus: vi.fn<() => Promise<unknown>>(),
  openCompanionExtensionDir: vi.fn<() => Promise<unknown>>(),
  listGatewayClients: vi.fn<() => Promise<unknown[]>>(),
  loadGatewayPairingChallenge: vi.fn<() => Promise<null>>(),
  listGatewayAuditLog: vi.fn<() => Promise<unknown[]>>(),
  listSelectableGatewaySpaces: vi.fn<() => Promise<unknown[]>>(),
  loadPendingOAuthAuthorization: vi.fn<() => Promise<null>>(),
}));

vi.mock("../../../foundation/ipc/listen-event", () => ({
  listenEvent: mocks.listenEvent,
}));

vi.mock("../../../foundation/desktop/logger", () => ({
  logDesktopError: mocks.logDesktopError,
}));

vi.mock("../local-gateway-operations", async (importOriginal) => {
  const actual = await importOriginal<typeof LocalGatewayOperationsModule>();
  return {
    ...actual,
    loadLocalGatewayStatus: mocks.loadLocalGatewayStatus,
    loadCompanionExtensionStatus: mocks.loadCompanionExtensionStatus,
    openCompanionExtensionDir: mocks.openCompanionExtensionDir,
    listGatewayClients: mocks.listGatewayClients,
    loadGatewayPairingChallenge: mocks.loadGatewayPairingChallenge,
    listGatewayAuditLog: mocks.listGatewayAuditLog,
    listSelectableGatewaySpaces: mocks.listSelectableGatewaySpaces,
    loadPendingOAuthAuthorization: mocks.loadPendingOAuthAuthorization,
  };
});

import { useLocalGateway } from "../use-local-gateway";
import { useLocalGatewayOAuth } from "../use-local-gateway-approvals";

describe("local-gateway event subscription lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.logDesktopError.mockResolvedValue(undefined);
    mocks.loadLocalGatewayStatus.mockResolvedValue({
      enabled: false,
      running: false,
      port: 47821,
      boundPort: null,
      bridgeUrl: "http://127.0.0.1:47821/api/v1",
      mcpUrl: "http://127.0.0.1:47821/mcp",
      allowedExtensionIds: [],
      lastError: null,
    });
    mocks.listGatewayClients.mockResolvedValue([]);
    mocks.loadCompanionExtensionStatus.mockResolvedValue({
      version: "0.6.2",
      installDir: null,
      ready: false,
    });
    mocks.loadGatewayPairingChallenge.mockResolvedValue(null);
    mocks.listGatewayAuditLog.mockResolvedValue([]);
    mocks.listSelectableGatewaySpaces.mockResolvedValue([]);
    mocks.loadPendingOAuthAuthorization.mockResolvedValue(null);
  });

  it("calls unlisten exactly once when useLocalGateway unmounts before listenEvent resolves", async () => {
    const sub = deferred<() => void>();
    const unlisten = vi.fn<() => void>();
    mocks.listenEvent.mockReturnValue(sub.promise);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Host = defineComponent({
      setup() {
        useLocalGateway();
        return () => null;
      },
    });
    const wrapper = mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient }]] } });
    wrapper.unmount();

    sub.resolve(unlisten);
    await flushPromises();
    queryClient.clear();

    expect(unlisten).toHaveBeenCalledTimes(1);
  });

  it("calls unlisten exactly once and logs subscription failures in useLocalGatewayOAuth", async () => {
    const sub = deferred<() => void>();
    const unlisten = vi.fn<() => void>();
    mocks.listenEvent.mockReturnValueOnce(sub.promise);

    const Host = defineComponent({
      setup() {
        useLocalGatewayOAuth();
        return () => null;
      },
    });
    const first = mount(Host);
    first.unmount();

    sub.resolve(unlisten);
    await flushPromises();
    expect(unlisten).toHaveBeenCalledTimes(1);

    mocks.listenEvent.mockRejectedValueOnce(new Error("event bus closed"));
    const second = mount(Host);
    await flushPromises();
    second.unmount();

    expect(mocks.logDesktopError).toHaveBeenCalledWith(expect.stringContaining("event bus closed"));
  });
});
