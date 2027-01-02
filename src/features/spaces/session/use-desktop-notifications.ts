import { nextTick, onScopeDispose, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { Router } from "vue-router";

import {
  listenNotificationAlert,
  listenNotificationNavigate,
  setDesktopActiveSpace,
} from "../../../foundation/desktop/notifications";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { useTaskStore } from "../../../foundation/tasks/task-store";
import type { DesktopNotificationAlert } from "../../../shared/contracts/generated/core/DesktopNotificationAlert";
import type { DesktopNotificationTarget } from "../../../shared/contracts/generated/core/DesktopNotificationTarget";
import type { WorkspaceRightSidebarController } from "../../../shared/contracts/workspace-right-sidebar";
import { toast } from "../../../shared/ui/toast";
import type { useSpaceStore } from "./space-store";

interface DesktopNotificationsOptions {
  store: ReturnType<typeof useSpaceStore>;
  rightSidebar: WorkspaceRightSidebarController | undefined;
  router: Router;
  openNode: (spaceId: string, nodeId: string) => Promise<void>;
}

export async function navigateNotificationTarget(
  options: DesktopNotificationsOptions,
  target: DesktopNotificationTarget,
): Promise<void> {
  const { store, rightSidebar, router, openNode } = options;
  if (router.currentRoute.value.name !== "spaces") {
    await router.push({ name: "spaces" });
    await nextTick();
  }
  if (target.spaceId && target.nodeId) {
    await openNode(target.spaceId, target.nodeId);
    return;
  }
  if (target.spaceId) {
    await store.openSpace(target.spaceId);
    await nextTick();
  }
  if (target.conversationId) {
    rightSidebar?.open();
    store.requestAsk("space", { conversationId: target.conversationId });
    return;
  }
  if (target.openTaskCenter) {
    useTaskStore().requestTaskCenterOpen();
  }
}

export function useDesktopNotifications(options: DesktopNotificationsOptions): void {
  const { t } = useI18n();
  let disposed = false;

  watch(
    () => options.store.activeSpaceId ?? null,
    (spaceId) => {
      void setDesktopActiveSpace(spaceId).catch(() => undefined);
    },
    { immediate: true },
  );

  const runNavigation = (target: DesktopNotificationTarget) => {
    void navigateNotificationTarget(options, target).catch((cause: unknown) => {
      toast.error(getErrorMessage(cause));
    });
  };

  const showAlert = (alert: DesktopNotificationAlert) => {
    const action = {
      label: t("tasks.notifications.open"),
      onClick: () => runNavigation(alert.target),
    };
    const toastOptions = { description: alert.body, action };
    if (alert.kind === "error") {
      toast.error(alert.title, toastOptions);
    } else if (alert.kind === "warning") {
      toast.warning(alert.title, toastOptions);
    } else if (alert.kind === "success") {
      toast.success(alert.title, toastOptions);
    } else {
      toast.info(alert.title, toastOptions);
    }
  };

  const navigateListener = listenNotificationNavigate(runNavigation);
  const alertListener = listenNotificationAlert(showAlert);

  void navigateListener.then((unlisten) => (disposed ? unlisten() : undefined)).catch(() => undefined);
  void alertListener.then((unlisten) => (disposed ? unlisten() : undefined)).catch(() => undefined);
  onScopeDispose(() => {
    disposed = true;
    void navigateListener.then((unlisten) => unlisten()).catch(() => undefined);
    void alertListener.then((unlisten) => unlisten()).catch(() => undefined);
  });
}
