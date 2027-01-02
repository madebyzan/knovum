import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LocalGatewayChangeEvent } from "../../../shared/contracts/generated/settings/LocalGatewayChangeEvent";
import type * as LocalGatewayOperationsModule from "../local-gateway-operations";
import {
  createGatewayStatus,
  mountLocalGatewaySettingsPane,
  resetGatewayOperationDefaults,
  type GatewayOperationMocks,
} from "./local-gateway-test-fixture";

const operations = vi.hoisted(
  () =>
    ({
      loadLocalGatewayStatus: vi.fn<() => Promise<unknown>>(),
      loadCompanionExtensionStatus: vi.fn<() => Promise<unknown>>(),
      openCompanionExtensionDir: vi.fn<() => Promise<unknown>>(),
      updateLocalGatewaySettings: vi.fn<() => Promise<unknown>>(),
      listGatewayClients: vi.fn<() => Promise<unknown>>(),
      createGatewayClient: vi.fn<() => Promise<unknown>>(),
      updateGatewayClient: vi.fn<() => Promise<unknown>>(),
      rotateGatewayClientToken: vi.fn<() => Promise<unknown>>(),
      revokeGatewayClient: vi.fn<() => Promise<unknown>>(),
      createGatewayPairingChallenge: vi.fn<() => Promise<unknown>>(),
      loadGatewayPairingChallenge: vi.fn<() => Promise<unknown>>(),
      cancelGatewayPairingChallenge: vi.fn<() => Promise<unknown>>(),
      listGatewayAuditLog: vi.fn<() => Promise<unknown>>(),
      clearGatewayAuditLog: vi.fn<() => Promise<unknown>>(),
      listSelectableGatewaySpaces: vi.fn<() => Promise<unknown>>(),
    }) as unknown as GatewayOperationMocks,
);

vi.mock("../../../foundation/ipc/listen-event", () => ({
  listenEvent: vi.fn<
    (_event: string, handler: (payload: LocalGatewayChangeEvent) => void) => Promise<() => void>
  >(async () => () => {}),
}));

vi.mock("../local-gateway-operations", async (importOriginal) => {
  const actual = await importOriginal<typeof LocalGatewayOperationsModule>();
  return { ...actual, ...operations };
});

describe("LocalGatewaySettingsPane connection and status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetGatewayOperationDefaults(operations);
  });

  it("renders running endpoints, validates ports & extension IDs inline, and saves valid allowlist additions", async () => {
    const wrapper = mountLocalGatewaySettingsPane();
    await flushPromises();

    expect(wrapper.get('[data-testid="gateway-mcp-url"]').text()).toBe("http://127.0.0.1:47821/mcp");
    expect(wrapper.get('[data-testid="gateway-extension-version"]').text()).toBe("v0.6.2");
    expect(wrapper.find('[data-testid="gateway-client-row-client-1"]').exists()).toBe(true);

    // Opening the managed companion extension directory triggers the backend IPC command.
    await wrapper.get('[data-testid="gateway-open-extension-dir"]').trigger("click");
    await flushPromises();
    expect(operations.openCompanionExtensionDir).toHaveBeenCalledTimes(1);

    // Expand Advanced settings to inspect bridge URL, port, and custom extension allowlist.
    expect(wrapper.find('[data-testid="gateway-port-input"]').exists()).toBe(false);
    await wrapper.get('[data-testid="gateway-advanced-toggle"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="gateway-bridge-url"]').text()).toBe("http://127.0.0.1:47821/api/v1");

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
    const wrapper = mountLocalGatewaySettingsPane();
    await flushPromises();

    expect(wrapper.find('[data-testid="gateway-load-retry"]').exists()).toBe(true);
    operations.loadLocalGatewayStatus.mockResolvedValueOnce(createGatewayStatus());
    await wrapper.get('[data-testid="gateway-load-retry"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[data-testid="gateway-mcp-url"]').exists()).toBe(true);
  });

  it("offers retry when port binding fails", async () => {
    operations.loadLocalGatewayStatus.mockResolvedValue(
      createGatewayStatus({
        enabled: true,
        running: false,
        boundPort: null,
        bridgeUrl: null,
        mcpUrl: null,
        lastError: "gateway-port-bind-failed: port in use",
      }),
    );
    const wrapper = mountLocalGatewaySettingsPane();
    await flushPromises();

    expect(wrapper.find('[data-testid="gateway-mcp-url"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="gateway-bind-error"]').exists()).toBe(true);
    await wrapper.get('[data-testid="gateway-bind-retry"]').trigger("click");
    await flushPromises();

    expect(operations.updateLocalGatewaySettings).toHaveBeenCalledWith({
      enabled: true,
      port: 47821,
      allowedExtensionIds: ["knovumext123"],
    });
  });
});
