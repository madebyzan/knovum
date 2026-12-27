import { useTimeoutFn } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, inject, ref, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { useTaskStore } from "../../../../../foundation/tasks/task-store";
import type { EnrichmentJobState } from "../../../../../shared/contracts/generated/spaces/EnrichmentJobState";
import type { CanvasNodeWork } from "../../../canvas/host/presentation/nodes/canvas-node-work";
import { useNodeWorkTask } from "../../../canvas/host/presentation/nodes/use-node-work-task";
import { canvasPreviewZoomKey } from "../../../canvas/host/viewport-zoom";
import type { SpaceNodePayload } from "../../../model/nodes/node-payload";
import { useCanvasNodeStatus } from "./use-canvas-node-status";

export const MEDIA_STATUS_RING_CIRCUMFERENCE = 31.42;
export const MEDIA_STATUS_FADE_START_PX = 96;
export const MEDIA_STATUS_FADE_RANGE_PX = 28;
const MEDIA_STATUS_INTERACTIVE_MIN_PX = MEDIA_STATUS_FADE_START_PX + MEDIA_STATUS_FADE_RANGE_PX / 2;
const MEDIA_STATUS_COMPACT_LABEL_MIN_PX = 120;
const COMPLETE_HOLD_MS = 1150;

type MediaStatusTone = "running" | "pending" | "warning" | "failed" | "done" | "editor";

export interface MediaStatusView {
  key: string;
  tone: MediaStatusTone;
  label: string;
  ariaLabel: string;
  shimmer: boolean;
  iconOnlyAtRest: boolean;
}

function enrichmentStatusView(
  params: {
    job: EnrichmentJobState;
    title: string;
    ariaLabel: string;
    selected: boolean;
  },
  t: (key: string) => string,
): MediaStatusView | undefined {
  const { job, title, ariaLabel, selected } = params;
  if (job.status === "failed") {
    return { key: "failed", tone: "failed", label: title, ariaLabel, shimmer: false, iconOnlyAtRest: false };
  }
  if (job.status === "awaiting_configuration") {
    // Passive model-configuration hints stay silent on unselected artwork so image galleries
    // remain pure, revealing only when the user explicitly selects the node.
    if (!selected) return undefined;
    return {
      key: "warning",
      tone: "warning",
      label: t("spaces.processing.jobStatus.awaiting_configuration"),
      ariaLabel,
      shimmer: false,
      iconOnlyAtRest: false,
    };
  }
  if (job.status === "pending") {
    return {
      key: "pending",
      tone: "pending",
      label: t("spaces.processing.jobStatus.pending"),
      ariaLabel,
      shimmer: false,
      iconOnlyAtRest: false,
    };
  }
  return { key: "running", tone: "running", label: title, ariaLabel, shimmer: true, iconOnlyAtRest: false };
}

function workStatusView(activeWork: CanvasNodeWork, label: string): MediaStatusView | undefined {
  if (activeWork.surface === "chrome") {
    const failed = activeWork.phase === "failed";
    return {
      key: failed ? "failed" : "running",
      tone: failed ? "failed" : "running",
      label,
      ariaLabel: label,
      shimmer: !failed,
      iconOnlyAtRest: false,
    };
  }
  if (activeWork.surface === "selection") {
    return { key: "running", tone: "running", label, ariaLabel: label, shimmer: true, iconOnlyAtRest: false };
  }
  return undefined;
}

export function useCanvasMediaStatus(options: {
  id: MaybeRefOrGetter<string>;
  data: MaybeRefOrGetter<SpaceNodePayload>;
  nodeWidth: MaybeRefOrGetter<number>;
  selected?: MaybeRefOrGetter<boolean>;
}) {
  const { t } = useI18n();
  const tasks = useTaskStore();
  const zoom = inject(
    canvasPreviewZoomKey,
    computed(() => 1),
  );
  const { enrichment, enrichmentTitle, enrichmentLabel, work, workLabel, openedInEditor } =
    useCanvasNodeStatus(options.id, options.data);
  const nodeWorkTask = useNodeWorkTask(options.id);

  const activeTask = computed(() => {
    const jobId = enrichment.value?.id;
    if (jobId) return tasks.tasks.find((candidate) => candidate.id === jobId);
    return nodeWorkTask.value;
  });

  const completedFlash = ref(false);
  const cancellingLocally = ref(false);
  const completeHoldTimeout = useTimeoutFn(
    () => {
      completedFlash.value = false;
    },
    COMPLETE_HOLD_MS,
    { immediate: false },
  );

  const isActivelyWorking = computed(
    () =>
      enrichment.value?.status === "running" ||
      (work.value?.surface === "chrome" && work.value.phase === "active") ||
      work.value?.surface === "selection",
  );

  const liveState = computed<MediaStatusView | undefined>(() => {
    if (enrichment.value) {
      const enrichmentState = enrichmentStatusView(
        {
          job: enrichment.value,
          title: enrichmentTitle.value,
          ariaLabel: enrichmentLabel.value,
          selected: Boolean(toValue(options.selected)),
        },
        t,
      );
      if (enrichmentState) return enrichmentState;
    }
    const activeWorkState = work.value ? workStatusView(work.value, workLabel.value) : undefined;
    if (activeWorkState) return activeWorkState;
    if (!openedInEditor.value) return undefined;
    const label = t("spaces.editor.tabs.opened");
    return { key: "editor", tone: "editor", label, ariaLabel: label, shimmer: false, iconOnlyAtRest: true };
  });

  watch(
    [isActivelyWorking, () => enrichment.value?.status, () => liveState.value?.tone],
    ([active, jobStatus, tone], [wasActive]) => {
      if (active) {
        completedFlash.value = false;
        completeHoldTimeout.stop();
        return;
      }
      const needsAttention =
        tone === "failed" ||
        tone === "warning" ||
        jobStatus === "failed" ||
        jobStatus === "awaiting_configuration";
      if (wasActive && !needsAttention && !cancellingLocally.value) {
        completedFlash.value = true;
        completeHoldTimeout.start();
      } else if (needsAttention) {
        completedFlash.value = false;
        completeHoldTimeout.stop();
      }
      cancellingLocally.value = false;
    },
  );

  const status = computed<MediaStatusView | undefined>(() => {
    if (liveState.value && liveState.value.tone !== "editor") return liveState.value;
    if (completedFlash.value) {
      const done = t("common.done");
      return {
        key: "done",
        tone: "done",
        label: done,
        ariaLabel: done,
        shimmer: false,
        iconOnlyAtRest: false,
      };
    }
    return liveState.value;
  });

  const showEdgeScan = computed(
    () =>
      enrichment.value?.status === "running" ||
      (work.value?.surface === "chrome" && work.value.phase === "active"),
  );

  const progress = computed(() =>
    status.value?.tone === "running" && activeTask.value?.progress !== undefined
      ? Math.round(clamp(activeTask.value.progress, 0, 100))
      : undefined,
  );
  const ringOffset = computed(() =>
    progress.value === undefined ? undefined : MEDIA_STATUS_RING_CIRCUMFERENCE * (1 - progress.value / 100),
  );

  const screenWidth = computed(() => toValue(options.nodeWidth) * zoom.value);
  const compact = computed(() => screenWidth.value < MEDIA_STATUS_COMPACT_LABEL_MIN_PX);
  const tooSmall = computed(() => screenWidth.value < MEDIA_STATUS_INTERACTIVE_MIN_PX);
  const labelExpandedAtRest = computed(() =>
    Boolean(status.value && !status.value.iconOnlyAtRest && !compact.value),
  );

  const canCancel = computed(
    () =>
      (status.value?.tone === "running" || status.value?.tone === "pending") &&
      Boolean(activeTask.value?.cancellable),
  );
  const canResolve = computed(
    () => status.value?.tone === "warning" && Boolean(activeTask.value?.resolvable),
  );
  const canRetry = computed(() => status.value?.tone === "failed" && Boolean(activeTask.value?.retryable));
  const canDismiss = computed(
    () => status.value?.tone === "failed" && Boolean(activeTask.value?.dismissible),
  );
  const hasActions = computed(
    () => canCancel.value || canResolve.value || canRetry.value || canDismiss.value,
  );

  return {
    activeTask,
    status,
    showEdgeScan,
    progress,
    ringOffset,
    tooSmall,
    labelExpandedAtRest,
    canCancel,
    canResolve,
    canRetry,
    canDismiss,
    hasActions,
    cancelTask() {
      if (!activeTask.value) return;
      cancellingLocally.value = true;
      void tasks.cancel(activeTask.value.id);
    },
    retryTask() {
      if (!activeTask.value) return;
      void tasks.retry(activeTask.value.id);
    },
    dismissTask() {
      if (!activeTask.value) return;
      void tasks.dismiss(activeTask.value.id);
    },
    resolveTask() {
      if (!canResolve.value || !activeTask.value) return;
      void tasks.resolve(activeTask.value.id);
    },
  };
}
