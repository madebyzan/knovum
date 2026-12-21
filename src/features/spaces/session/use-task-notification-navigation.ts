import { nextTick, onScopeDispose, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { Router } from "vue-router";
import { toast } from "vue-sonner";

import {
  listenTaskNotificationActivated,
  listenTaskNotificationInApp,
  setNotificationActiveSpace,
} from "../../../foundation/desktop/task-notifications";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { useTaskStore } from "../../../foundation/tasks/task-store";
import type { DesktopTaskNavigation } from "../../../shared/contracts/generated/core/DesktopTaskNavigation";
import type { DesktopTaskNotificationEvent } from "../../../shared/contracts/generated/core/DesktopTaskNotificationEvent";
import type { WorkspaceRightSidebarController } from "../../../shared/contracts/workspace-right-sidebar";
import type { useSpaceStore } from "./space-store";

interface TaskNotificationNavigationOptions {
  store: ReturnType<typeof useSpaceStore>;
  rightSidebar: WorkspaceRightSidebarController | undefined;
  router: Router;
  openNode: (spaceId: string, nodeId: string) => Promise<void>;
}

export async function navigateTaskNotification(
  options: TaskNotificationNavigationOptions,
  navigation: DesktopTaskNavigation,
): Promise<void> {
  const { store, rightSidebar, router, openNode } = options;
  if (router.currentRoute.value.name !== "spaces") {
    await router.push({ name: "spaces" });
    await nextTick();
  }
  if (navigation.spaceId && navigation.nodeId) {
    await openNode(navigation.spaceId, navigation.nodeId);
    return;
  }
  if (navigation.spaceId) {
    await store.openSpace(navigation.spaceId);
    await nextTick();
  }
  if (navigation.conversationId) {
    rightSidebar?.open();
    store.requestAsk("space", { conversationId: navigation.conversationId });
    return;
  }
  if (navigation.openTaskCenter) {
    useTaskStore().requestTaskCenterOpen();
  }
}

export function useTaskNotificationNavigation(options: TaskNotificationNavigationOptions): void {
  const { t } = useI18n();
  let disposed = false;

  watch(
    () => options.store.activeSpaceId ?? null,
    (spaceId) => {
      void setNotificationActiveSpace(spaceId).catch(() => undefined);
    },
    { immediate: true },
  );

  const runNavigation = (navigation: DesktopTaskNavigation) => {
    void navigateTaskNotification(options, navigation).catch((cause: unknown) => {
      toast.error(getErrorMessage(cause));
    });
  };

  const showInAppNotification = (event: DesktopTaskNotificationEvent) => {
    const action = {
      label: t("tasks.notifications.open"),
      onClick: () => runNavigation(event.navigation),
    };
    const toastOptions = { description: event.body, action };
    if (event.kind === "failed") {
      toast.error(event.title, toastOptions);
    } else if (event.kind === "attention") {
      toast.warning(event.title, toastOptions);
    } else {
      toast(event.title, toastOptions);
    }
  };

  const activated = listenTaskNotificationActivated(runNavigation);
  const inApp = listenTaskNotificationInApp(showInAppNotification);

  void activated.then((unlisten) => (disposed ? unlisten() : undefined)).catch(() => undefined);
  void inApp.then((unlisten) => (disposed ? unlisten() : undefined)).catch(() => undefined);
  onScopeDispose(() => {
    disposed = true;
    void activated.then((unlisten) => unlisten()).catch(() => undefined);
    void inApp.then((unlisten) => unlisten()).catch(() => undefined);
  });
}
