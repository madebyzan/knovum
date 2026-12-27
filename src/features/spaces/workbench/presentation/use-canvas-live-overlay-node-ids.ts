import { storeToRefs } from "pinia";
import { computed, inject, toValue, type MaybeRefOrGetter } from "vue";

import type { EnrichmentJobProjection } from "../../../../shared/contracts/generated/spaces/EnrichmentJobProjection";
import { enrichmentProjectionKey } from "../../enrichment/enrichment-projection-key";
import { useImageEditSessionStore } from "../../image-editing/image-edit-session-store";
import { useSpaceStore } from "../../session/space-store";

const LIVE_OVERLAY_ENRICHMENT_STATUSES = new Set(["running", "pending", "failed"]);

function addEnrichmentOverlayIds(
  ids: Set<string>,
  jobs: readonly EnrichmentJobProjection[] | undefined,
  activeSpaceId: string,
) {
  if (!jobs) return;
  for (const { job } of jobs) {
    if (job.spaceId === activeSpaceId && LIVE_OVERLAY_ENRICHMENT_STATUSES.has(job.status)) {
      ids.add(job.nodeId);
    }
  }
}

/**
 * Computes the set of node IDs in the active Space that currently carry live canvas status overlays
 * (active/failed enrichment jobs, media analysis, applying image edits, or open editor tabs).
 * Passive images/videos/PDFs/websites stay on the fast Konva bitmap layer unless included here,
 * ensuring status indicators appear consistently on both sectioned and unsectioned nodes.
 */
export function useCanvasLiveOverlayNodeIds(spaceId: MaybeRefOrGetter<string | undefined>) {
  const spaceStore = useSpaceStore();
  const { mediaAnalysisIds, editorTabs } = storeToRefs(spaceStore);
  const enrichmentJobs = inject(enrichmentProjectionKey);
  const imageEditSession = useImageEditSessionStore();

  return computed<ReadonlySet<string>>(() => {
    const activeSpaceId = toValue(spaceId);
    const ids = new Set<string>();
    if (!activeSpaceId) return ids;

    addEnrichmentOverlayIds(ids, enrichmentJobs?.value, activeSpaceId);
    for (const nodeId of mediaAnalysisIds.value) ids.add(nodeId);
    if (imageEditSession.applying && imageEditSession.active?.nodeId) {
      ids.add(imageEditSession.active.nodeId);
    }
    for (const tab of editorTabs.value) {
      if (tab.spaceId === activeSpaceId) ids.add(tab.nodeId);
    }
    return ids;
  });
}
