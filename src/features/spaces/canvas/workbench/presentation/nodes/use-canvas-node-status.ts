import { storeToRefs } from "pinia";
import { computed, inject, toValue, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { enrichmentProjectionKey } from "../../../../enrichment/enrichment-projection-key";
import { enrichmentJobTitle } from "../../../../enrichment/job-tasks";
import { useImageEditSessionStore } from "../../../../image-editing/image-edit-session-store";
import type { SpaceNodePayload } from "../../../../model/nodes/node-payload";
import { useSpaceStore } from "../../../../session/space-store";
import { canvasNodeWork } from "../../../host/presentation/nodes/canvas-node-work";
import { useCanvasSpaceContext } from "../canvas-space-context";

const ACTIONABLE_STATUS_RANK = {
  failed: 0,
  awaiting_configuration: 1,
  running: 2,
  pending: 3,
} as const;
type ActionableEnrichmentStatus = keyof typeof ACTIONABLE_STATUS_RANK;

function isActionableStatus(status: string): status is ActionableEnrichmentStatus {
  return status in ACTIONABLE_STATUS_RANK;
}

export function useCanvasNodeStatus(
  nodeId: MaybeRefOrGetter<string>,
  data: MaybeRefOrGetter<SpaceNodePayload>,
) {
  const { t } = useI18n();
  const spaceStore = useSpaceStore();
  const { mediaAnalysisIds } = storeToRefs(spaceStore);
  const canvasSpace = useCanvasSpaceContext();
  const enrichmentJobs = inject(enrichmentProjectionKey);
  if (!enrichmentJobs) throw new Error("Canvas enrichment projection is unavailable");
  const imageEditSession = useImageEditSessionStore();

  const enrichment = computed(() => {
    if (!canvasSpace.active.value) return undefined;
    const currentNodeId = toValue(nodeId);
    const owningSpaceId = canvasSpace.spaceId.value;
    let best: { job: (typeof enrichmentJobs.value)[number]["job"]; rank: number } | undefined;
    for (const { job } of enrichmentJobs.value) {
      if (job.spaceId !== owningSpaceId || job.nodeId !== currentNodeId) continue;
      if (!isActionableStatus(job.status)) continue;
      const rank = ACTIONABLE_STATUS_RANK[job.status];
      if (!best || rank < best.rank) best = { job, rank };
    }
    return best?.job;
  });

  const enrichmentTitle = computed(() =>
    enrichment.value ? enrichmentJobTitle(enrichment.value.jobType) : "",
  );
  const enrichmentLabel = computed(() =>
    enrichment.value
      ? `${enrichmentTitle.value} · ${t(`spaces.processing.jobStatus.${enrichment.value.status}`)}`
      : "",
  );

  const work = computed(() => {
    const currentNodeId = toValue(nodeId);
    return canvasNodeWork(toValue(data), {
      mediaAnalysis: mediaAnalysisIds.value.includes(currentNodeId) && !enrichment.value,
      imageEditApplying: imageEditSession.applying && imageEditSession.active?.nodeId === currentNodeId,
    });
  });
  const workLabel = computed(() => (work.value ? t(work.value.labelKey) : ""));

  const openedInEditor = computed(() => {
    const currentNodeId = toValue(nodeId);
    const owningSpaceId = canvasSpace.spaceId.value;
    return spaceStore.editorTabs.some((tab) => tab.spaceId === owningSpaceId && tab.nodeId === currentNodeId);
  });

  return {
    enrichment,
    enrichmentTitle,
    enrichmentLabel,
    work,
    workLabel,
    openedInEditor,
  };
}
