import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentApprovalDecision } from "../../shared/contracts/generated/ai/AgentApprovalDecision";
import type { AgentApprovalRequest } from "../../shared/contracts/generated/ai/AgentApprovalRequest";
import AgentApprovalHost from "../AgentApprovalHost.vue";

const approvalMocks = vi.hoisted(() => ({
  respond: vi.fn<(requestId: string, decision: AgentApprovalDecision) => Promise<void>>(),
  stop: vi.fn<() => void>(),
  handlers: undefined as
    | {
        onRequested: (payload: AgentApprovalRequest) => void;
        onResolved: (requestId: string) => void;
      }
    | undefined,
  subscribe:
    vi.fn<
      (handlers: {
        onRequested: (payload: AgentApprovalRequest) => void;
        onResolved: (requestId: string) => void;
      }) => Promise<() => void>
    >(),
}));

vi.mock("../../foundation/ai/agent-approvals", () => ({
  respondAgentApproval: approvalMocks.respond,
  subscribeAgentApprovals: approvalMocks.subscribe,
}));
vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
  }),
}));

const UiDialogStub = {
  props: ["open", "title", "description"],
  emits: ["update:open"],
  template: '<div data-testid="approval-dialog"><slot /><slot name="footer" /></div>',
};

function makeRequest(overrides: Partial<AgentApprovalRequest> = {}): AgentApprovalRequest {
  return {
    requestId: "req-1",
    agentLabel: "Claude Code",
    title: "Run git status",
    toolKind: "shell",
    paths: ["/workspace/repo"],
    approvalMode: "workspace_auto",
    ...overrides,
  };
}

describe("AgentApprovalHost", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    approvalMocks.handlers = undefined;
    approvalMocks.respond.mockResolvedValue(undefined);
    approvalMocks.subscribe.mockImplementation(async (handlers) => {
      approvalMocks.handlers = handlers;
      return approvalMocks.stop;
    });
  });

  it("queues multiple requests, displays queue count and approval mode risk context, and resolves in order", async () => {
    const wrapper = mount(AgentApprovalHost, { global: { stubs: { UiDialog: UiDialogStub } } });
    await flushPromises();
    expect(wrapper.find('[data-testid="approval-dialog"]').exists()).toBe(false);

    approvalMocks.handlers!.onRequested(makeRequest({ requestId: "req-1", approvalMode: "full_access" }));
    approvalMocks.handlers!.onRequested(makeRequest({ requestId: "req-1", approvalMode: "full_access" }));
    approvalMocks.handlers!.onRequested(
      makeRequest({ requestId: "req-2", title: "Edit README.md", approvalMode: "read_only" }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="approval-dialog"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="approval-queue-count"]').text()).toContain('"current":1,"total":2');
    expect(wrapper.get('[data-testid="approval-mode-context"]').text()).toContain(
      "settings.agents.policy.permissions.fullAccess",
    );

    await wrapper.get('[data-testid="approval-allow-once"]').trigger("click");
    await flushPromises();
    expect(approvalMocks.respond).toHaveBeenCalledWith("req-1", "allow_once");

    expect(wrapper.find('[data-testid="approval-queue-count"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="approval-mode-context"]').text()).toContain(
      "settings.agents.policy.permissions.readOnly",
    );

    approvalMocks.handlers!.onResolved("req-2");
    await flushPromises();
    expect(wrapper.find('[data-testid="approval-dialog"]').exists()).toBe(false);

    wrapper.unmount();
    expect(approvalMocks.stop).toHaveBeenCalledOnce();
  });

  it("shows inline error feedback without dropping the request when respond IPC fails, and allows retry or dismiss", async () => {
    approvalMocks.respond.mockRejectedValueOnce(new Error("IPC channel unavailable"));
    const wrapper = mount(AgentApprovalHost, { global: { stubs: { UiDialog: UiDialogStub } } });
    await flushPromises();

    approvalMocks.handlers!.onRequested(makeRequest({ requestId: "req-err" }));
    await flushPromises();

    await wrapper.get('[data-testid="approval-allow-once"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[data-testid="approval-dialog"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="approval-response-error"]').text()).toContain(
      "IPC channel unavailable",
    );
    expect(wrapper.find('[data-testid="approval-dismiss"]').exists()).toBe(true);

    // Retry succeeds and clears dialog
    await wrapper.get('[data-testid="approval-reject"]').trigger("click");
    await flushPromises();
    expect(approvalMocks.respond).toHaveBeenLastCalledWith("req-err", "reject_once");
    expect(wrapper.find('[data-testid="approval-dialog"]').exists()).toBe(false);

    // Failed request can also be dismissed locally
    approvalMocks.respond.mockRejectedValueOnce(new Error("Request timed out"));
    approvalMocks.handlers!.onRequested(makeRequest({ requestId: "req-stale" }));
    await flushPromises();
    await wrapper.get('[data-testid="approval-reject"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="approval-response-error"]').text()).toContain("Request timed out");
    await wrapper.get('[data-testid="approval-dismiss"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="approval-dialog"]').exists()).toBe(false);

    wrapper.unmount();
  });

  it("cleans up listeners immediately if unmounted while subscription is still pending", async () => {
    let resolveSubscribe!: (stop: () => void) => void;
    approvalMocks.subscribe.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSubscribe = resolve;
      }),
    );

    const wrapper = mount(AgentApprovalHost, { global: { stubs: { UiDialog: UiDialogStub } } });
    wrapper.unmount();
    resolveSubscribe(approvalMocks.stop);
    await flushPromises();

    expect(approvalMocks.stop).toHaveBeenCalledOnce();
  });
});
