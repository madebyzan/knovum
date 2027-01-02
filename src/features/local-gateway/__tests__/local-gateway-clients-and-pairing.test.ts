import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LocalGatewayChangeEvent } from "../../../shared/contracts/generated/settings/LocalGatewayChangeEvent";
import type * as LocalGatewayOperationsModule from "../local-gateway-operations";
import {
  createGatewayClientFixture,
  mountLocalGatewaySettingsPane,
  resetGatewayOperationDefaults,
  type GatewayEventHandler,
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

const eventHandlers = vi.hoisted(() => ({
  onGatewayChange: undefined as GatewayEventHandler,
}));

vi.mock("../../../foundation/ipc/listen-event", () => ({
  listenEvent: vi.fn<
    (_event: string, handler: (payload: LocalGatewayChangeEvent) => void) => Promise<() => void>
  >(async (_event, handler) => {
    eventHandlers.onGatewayChange = handler;
    return () => {
      eventHandlers.onGatewayChange = undefined;
    };
  }),
}));

vi.mock("../local-gateway-operations", async (importOriginal) => {
  const actual = await importOriginal<typeof LocalGatewayOperationsModule>();
  return { ...actual, ...operations };
});

describe("LocalGatewaySettingsPane clients, pairing, and audit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eventHandlers.onGatewayChange = undefined;
    resetGatewayOperationDefaults(operations);
  });

  it("creates a client, reveals the one-time token, and allows re-opening setup snippets for existing clients", async () => {
    operations.createGatewayClient.mockResolvedValue({
      client: createGatewayClientFixture({ id: "client-2", name: "Claude Code" }),
      token: "knv_gw_issued_once_secret",
    });

    const wrapper = mountLocalGatewaySettingsPane();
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

    // Open setup snippets for existing client via its overflow menu without rotating token.
    await wrapper
      .get('[data-testid="gateway-client-menu-client-1"]')
      .trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    document.body.querySelector<HTMLElement>('[role="menuitem"]')!.click();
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

    const wrapper = mountLocalGatewaySettingsPane();
    await flushPromises();

    await wrapper.get('[data-testid="gateway-extension-more"]').trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const pairMenuItem = document.body.querySelector<HTMLElement>('[role="menuitem"]');
    expect(pairMenuItem).not.toBeNull();
    pairMenuItem!.click();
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

    const wrapper = mountLocalGatewaySettingsPane();
    await flushPromises();

    await wrapper.get('[data-testid="gateway-tab-audit"]').trigger("mousedown", { button: 0 });
    await flushPromises();

    const row = wrapper.get('[data-testid="gateway-audit-row"]');
    expect(row.text()).toContain("Cursor IDE");
    expect(row.text()).toContain("Research");
    expect(row.text()).toContain("Existing Article");
  });
});
