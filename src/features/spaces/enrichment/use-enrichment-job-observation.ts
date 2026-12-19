import { onScopeDispose, type Ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { i18n } from "../../../foundation/i18n/instance";
import { listenEvent } from "../../../foundation/ipc/listen-event";
import { updateTaskProgress } from "../../../foundation/runtime/resource-progress";
import { useTaskStore } from "../../../foundation/tasks/task-store";
import { tauriEvents } from "../../../shared/contracts/generated/core/tauri-events";
import type { EnrichmentJobUpdate } from "../../../shared/contracts/generated/spaces/EnrichmentJobUpdate";
import {
  appendSpaceMediaAnalysisPreview,
  clearSpaceMediaAnalysisPreview,
  type SpaceMediaAnalysisPreviews,
} from "../model/media/analysis-preview";
import type { SpaceNodePayload } from "../model/nodes/node-payload";
import { validateSpaceNodePayload } from "../model/nodes/node-validation";
import { refreshEnrichmentJobs } from "./enrichment-jobs-query";
import { ENRICHMENT_TASK_PRODUCER } from "./job-tasks";

export interface SpaceEnrichmentObserverContext {
  activeSpaceId: Ref<string | undefined>;
  analysisIds: Ref<string[]>;
  analysisPreviews: Ref<SpaceMediaAnalysisPreviews>;
  applyNodeContentForSpace(spaceId: string, nodeId: string, payload: SpaceNodePayload): void;
}

export function useEnrichmentJobObservation(context: SpaceEnrichmentObserverContext) {
  const tasks = useTaskStore();
  let disposed = false;
  const subscription = listenEvent(tauriEvents.enrichmentUpdated, (payload) => {
    const current = tasks.tasks.find(
      (task) => task.id === payload.jobId && task.producer === ENRICHMENT_TASK_PRODUCER,
    );
    projectMediaProgress(context, payload);
    if (payload.progress?.resources) updateTaskProgress(tasks, payload.jobId, payload.progress.resources);
    else if (payload.progress)
      tasks.progress(payload.jobId, payload.progress.progressPct, payload.progress.stage);
    if (payload.data)
      context.applyNodeContentForSpace(
        payload.spaceId,
        payload.nodeId,
        validateSpaceNodePayload(payload.data),
      );
    if (payload.status !== "running" || current?.status !== "running")
      void refreshEnrichmentJobs().catch(reportSubscriptionFailure);
  });
  const failure = listenEvent(tauriEvents.enrichmentFailed, (payload) => {
    tasks.start(
      i18n.global.t("spaces.processing.queue.title"),
      undefined,
      undefined,
      "space-enrichment-scheduler",
    );
    tasks.fail("space-enrichment-scheduler", payload);
  });
  for (const registration of [subscription, failure]) {
    void registration
      .then((unlisten) => {
        return disposed ? unlisten() : undefined;
      })
      .catch(reportSubscriptionFailure);
  }
  onScopeDispose(() => {
    disposed = true;
    for (const registration of [subscription, failure])
      void registration.then((unlisten) => unlisten()).catch(reportSubscriptionFailure);
  });

  function reportSubscriptionFailure(error: unknown) {
    tasks.start(
      i18n.global.t("spaces.processing.queue.title"),
      undefined,
      undefined,
      "space-enrichment-observation",
    );
    tasks.fail("space-enrichment-observation", getErrorMessage(error));
  }
}

function projectMediaProgress(context: SpaceEnrichmentObserverContext, payload: EnrichmentJobUpdate) {
  if (
    context.activeSpaceId.value === payload.spaceId &&
    ["transcribe_media", "align_media_transcript", "diarize_media_transcript"].includes(payload.jobType)
  ) {
    if (payload.status === "running" || payload.status === "pending") {
      if (!context.analysisIds.value.includes(payload.nodeId))
        context.analysisIds.value = [...context.analysisIds.value, payload.nodeId];
      if (payload.jobType === "transcribe_media" && payload.progress?.partial)
        appendSpaceMediaAnalysisPreview({
          previews: context.analysisPreviews,
          nodeId: payload.nodeId,
          progress: payload.progress.progressPct,
          partial: payload.progress.partial,
        });
    } else {
      context.analysisIds.value = context.analysisIds.value.filter((id) => id !== payload.nodeId);
      clearSpaceMediaAnalysisPreview(context.analysisPreviews, payload.nodeId);
    }
  }
}
