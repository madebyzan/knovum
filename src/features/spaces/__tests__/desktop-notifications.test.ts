import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { Router } from "vue-router";

import { useTaskStore } from "../../../foundation/tasks/task-store";
import { navigateNotificationTarget } from "../session/use-desktop-notifications";

function createHarness(routeName = "spaces") {
  const openSpace = vi.fn<(spaceId: string) => Promise<void>>().mockResolvedValue();
  const requestAsk = vi.fn<(scope: string, options?: { conversationId?: string }) => void>();
  const openNode = vi.fn<(spaceId: string, nodeId: string) => Promise<void>>().mockResolvedValue();
  const openRightSidebar = vi.fn<() => void>();
  const push = vi.fn<(target: { name: string }) => Promise<void>>().mockResolvedValue();
  const router = {
    currentRoute: ref({ name: routeName }),
    push,
  } as unknown as Router;

  return {
    openSpace,
    requestAsk,
    openNode,
    openRightSidebar,
    push,
    options: {
      store: { openSpace, requestAsk } as never,
      rightSidebar: { open: openRightSidebar, close: () => {} },
      router,
      openNode,
    },
  };
}

describe("navigateNotificationTarget", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("leaves Settings and opens the target node when both spaceId and nodeId are provided", async () => {
    const harness = createHarness("settings");
    await navigateNotificationTarget(harness.options, {
      spaceId: "space-1",
      nodeId: "node-9",
      conversationId: null,
      openTaskCenter: false,
    });
    expect(harness.push).toHaveBeenCalledExactlyOnceWith({ name: "spaces" });
    expect(harness.openNode).toHaveBeenCalledExactlyOnceWith("space-1", "node-9");
    expect(harness.openSpace).not.toHaveBeenCalled();
  });

  it("opens the Space, reveals the right sidebar, and selects the conversation for Agent notifications", async () => {
    const harness = createHarness("spaces");
    await navigateNotificationTarget(harness.options, {
      spaceId: "space-2",
      nodeId: null,
      conversationId: "conv-7",
      openTaskCenter: false,
    });
    expect(harness.openSpace).toHaveBeenCalledExactlyOnceWith("space-2");
    expect(harness.openRightSidebar).toHaveBeenCalledOnce();
    expect(harness.requestAsk).toHaveBeenCalledExactlyOnceWith("space", { conversationId: "conv-7" });
  });

  it("opens Task Center when the notification targets an unscoped task", async () => {
    const harness = createHarness("spaces");
    const taskStore = useTaskStore();
    expect(taskStore.taskCenterOpenNonce).toBe(0);

    await navigateNotificationTarget(harness.options, {
      spaceId: null,
      nodeId: null,
      conversationId: null,
      openTaskCenter: true,
    });

    expect(taskStore.taskCenterOpenNonce).toBe(1);
    expect(harness.openSpace).not.toHaveBeenCalled();
  });
});
