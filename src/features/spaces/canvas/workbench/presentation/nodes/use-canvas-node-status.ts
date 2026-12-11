import { storeToRefs } from "pinia";
import { computed, inject, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { enrichmentProjectionKey } from "../../../../enrichment/enrichment-projection-key";
import { enrichmentJobTitle } from "../../../../enrichment/job-tasks";
import { useImageEditSessionStore } from "../../../../image-editing/image-edit-session-store";
import type { SpaceNodePayload } from "../../../../model/nodes/node-payload";
import { useSpaceStore } from "../../../../session/space-store";
import { canvasNodeWork } from "../../../host/presentation/nodes/canvas-node-work";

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

export function useCanvasNodeStatus(nodeId: Readonly<Ref<string>>, data: Readonly<Ref<SpaceNodePayload>>) {
  const { t } = useI18n();
  const spaceStore = useSpaceStore();
  const { activeSpaceId, mediaAnalysisIds } = storeToRefs(spaceStore);
  const enrichmentJobs = inject(enrichmentProjectionKey);
  if (!enrichmentJobs) throw new Error("Canvas enrichment projection is unavailable");
  const imageEditSession = useImageEditSessionStore();

  const enrichment = computed(() => {
    let best: { job: (typeof enrichmentJobs.value)[number]["job"]; rank: number } | undefined;
    for (const { job } of enrichmentJobs.value) {
      if (job.spaceId !== activeSpaceId.value || job.nodeId !== nodeId.value) continue;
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

  const work = computed(() =>
    canvasNodeWork(data.value, {
      mediaAnalysis: mediaAnalysisIds.value.includes(nodeId.value) && !enrichment.value,
      imageEditApplying: imageEditSession.applying && imageEditSession.active?.nodeId === nodeId.value,
    }),
  );
  const workLabel = computed(() => (work.value ? t(work.value.labelKey) : ""));

  const openedInEditor = computed(() =>
    spaceStore.editorTabs.some((tab) => tab.spaceId === activeSpaceId.value && tab.nodeId === nodeId.value),
  );

  return {
    enrichment,
    enrichmentTitle,
    enrichmentLabel,
    work,
    workLabel,
    openedInEditor,
  };
}
