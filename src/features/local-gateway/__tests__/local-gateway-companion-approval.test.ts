import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { i18n } from "../../../foundation/i18n/instance";
import type { DecideCompanionApprovalRequest } from "../../../shared/contracts/generated/settings/DecideCompanionApprovalRequest";
import type { LocalGatewayChangeEvent } from "../../../shared/contracts/generated/settings/LocalGatewayChangeEvent";
import type { PendingCompanionApproval } from "../../../shared/contracts/generated/settings/PendingCompanionApproval";
import type { PendingOAuthAuthorization } from "../../../shared/contracts/generated/settings/PendingOAuthAuthorization";
import type * as LocalGatewayOperationsModule from "../local-gateway-operations";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import LocalGatewayApprovalHost from "../LocalGatewayApprovalHost.vue";

const eventHandlers = vi.hoisted(() => {
  const listeners = new Set<(payload: LocalGatewayChangeEvent) => void>();
  return {
    listeners,
    emit(payload: LocalGatewayChangeEvent) {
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
  loadPendingOAuthAuthorization: vi.fn<() => Promise<PendingOAuthAuthorization | null>>(),
  loadPendingCompanionApproval: vi.fn<() => Promise<PendingCompanionApproval | null>>(),
  decideCompanionApproval:
    vi.fn<(request: DecideCompanionApprovalRequest) => Promise<PendingCompanionApproval | null>>(),
  listSelectableGatewaySpaces: vi.fn<() => Promise<GatewaySpaceOption[]>>(),
}));

vi.mock("../local-gateway-operations", async (importOriginal) => {
  const actual = await importOriginal<typeof LocalGatewayOperationsModule>();
  return { ...actual, ...operations };
});

function createPendingApproval(): PendingCompanionApproval {
  return {
    requestId: "comp-req-1",
    clientName: "Chrome Companion",
    extensionId: "dgeinpaiaelhjmcejhlcdfndkkdhmibk",
    suggestedAccessLevel: "read_write",
    expiresAt: Date.now() + 120_000,
  };
}

describe("Companion extension desktop approval dialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eventHandlers.listeners.clear();
    operations.loadPendingOAuthAuthorization.mockResolvedValue(null);
    operations.loadPendingCompanionApproval.mockResolvedValue(null);
    operations.decideCompanionApproval.mockResolvedValue(null);
    operations.listSelectableGatewaySpaces.mockResolvedValue([
      { id: "space-inbox", kind: "inbox", title: "Inbox" },
    ]);
  });

  it("opens on companion_approval_pending event and submits one-click approval or denial", async () => {
    const wrapper = mount(LocalGatewayApprovalHost, {
      attachTo: document.body,
      global: { plugins: [i18n] },
    });
    onTestFinished(() => wrapper.unmount());
    await flushPromises();
    expect(document.body.querySelector('[data-testid="gateway-companion-approval-dialog"]')).toBeNull();

    operations.loadPendingCompanionApproval.mockResolvedValue(createPendingApproval());
    eventHandlers.emit({ kind: "companion_approval_pending", clientName: "Chrome Companion" });
    await flushPromises();

    expect(document.body.querySelector('[data-testid="gateway-companion-approval-dialog"]')).not.toBeNull();
    document.body
      .querySelector<HTMLButtonElement>('[data-testid="gateway-companion-approval-approve"]')!
      .click();
    await flushPromises();

    expect(operations.decideCompanionApproval).toHaveBeenCalledOnce();
    expect(operations.decideCompanionApproval).toHaveBeenCalledWith({
      requestId: "comp-req-1",
      decision: {
        kind: "approve",
        name: "Chrome Companion",
        accessLevel: "read_write",
        allowedSpaceIds: null,
      },
    });
  });
});
