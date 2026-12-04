<script setup lang="ts">
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import { onMounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { toast } from "vue-sonner";

import { logDesktopError as logError } from "../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../foundation/errors/error-format";
import { useTaskStore } from "../foundation/tasks/task-store";
import {
  MESSAGE_KEY_BY_UPDATE_FAILURE,
  LABEL_KEY_BY_UPDATE_STATUS,
} from "../foundation/updates/update-presentation";
import { UPDATE_TASK_ID, useUpdateStore } from "../foundation/updates/update-store";
import { isApplicationLeaveCancelled } from "../shared/contracts/application-leave";
import type { UpdateState } from "../shared/contracts/generated/core/UpdateState";

const updates = useUpdateStore();
const tasks = useTaskStore();
const router = useRouter();
const { t } = useI18n();
const notifiedVersions = new Set<string>();
const notifiedReadyVersions = new Set<string>();

onMounted(() => {
  void updates.initialize().catch((error) => {
    void logError(`Updater initialization failed: ${formatErrorDiagnostic(error)}`);
    toast.error(t("updates.action.failed"));
  });
});

function reviewUpdate() {
  void router.push({ path: "/settings", query: { pane: "about" } });
}

async function installReadyUpdate() {
  try {
    await updates.install();
  } catch (error) {
    if (isApplicationLeaveCancelled(error)) return;
    toast.error(t("updates.action.failed"));
    void logError(`Application update installation failed: ${formatErrorDiagnostic(error)}`);
  }
}

function announceUpdate(state: UpdateState) {
  if (state.status === "available" && !notifiedVersions.has(state.release.version)) {
    notifiedVersions.add(state.release.version);
    toast.info(t("updates.available.title", { version: state.release.version }), {
      duration: 8000,
      action: { label: t("updates.available.review"), onClick: reviewUpdate },
    });
    return;
  }
  if (state.status === "ready" && !notifiedReadyVersions.has(state.release.version)) {
    notifiedReadyVersions.add(state.release.version);
    toast.success(t("updates.ready.title", { version: state.release.version }), {
      duration: 10000,
      action: {
        label: updates.canInstall ? t("updates.install.action") : t("updates.available.review"),
        onClick: () => {
          if (updates.canInstall) void installReadyUpdate();
          else reviewUpdate();
        },
      },
    });
  }
}

function reflectProgress(state: Extract<UpdateState, { status: "downloading" | "verifying" }>) {
  if (!tasks.running.some((task) => task.id === UPDATE_TASK_ID)) {
    tasks.dismiss(UPDATE_TASK_ID);
    tasks.restoreRunning(
      { id: UPDATE_TASK_ID, title: t("updates.title"), startedAt: Date.now() },
      updates.cancelDownload,
    );
    tasks.setOpen(UPDATE_TASK_ID, reviewUpdate);
  }
  const message = t(LABEL_KEY_BY_UPDATE_STATUS[state.status]);
  if (state.status === "downloading" && state.total) {
    tasks.progress(UPDATE_TASK_ID, (state.downloaded / state.total) * 100, message);
  } else {
    tasks.indeterminate(UPDATE_TASK_ID, message);
  }
  tasks.setCancellation(UPDATE_TASK_ID, state.status === "downloading" ? updates.cancelDownload : undefined);
}

function reflectTask(state: UpdateState) {
  switch (state.status) {
    case "downloading":
    case "verifying":
      reflectProgress(state);
      break;
    case "ready":
      tasks.setOpen(UPDATE_TASK_ID, reviewUpdate);
      tasks.succeed(UPDATE_TASK_ID);
      break;
    case "failed":
      tasks.fail(UPDATE_TASK_ID, t(MESSAGE_KEY_BY_UPDATE_FAILURE[state.reason]));
      break;
    case "available":
      tasks.cancelled(UPDATE_TASK_ID);
      break;
  }
}

watch(
  () => updates.state,
  (state) => {
    if (!state) return;
    announceUpdate(state);
    reflectTask(state);
  },
  { immediate: true },
);
</script>

<template>
  <DialogRoot :open="updates.installing" :modal="true">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-surface-chrome/90" />
      <DialogContent
        data-app-command-scope=""
        class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 text-fg-primary outline-none"
        @escape-key-down.prevent
        @pointer-down-outside.prevent
        @interact-outside.prevent
      >
        <DialogTitle class="font-semibold">{{ t("updates.install.title") }}</DialogTitle>
        <DialogDescription>{{ t("updates.install.description") }}</DialogDescription>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
