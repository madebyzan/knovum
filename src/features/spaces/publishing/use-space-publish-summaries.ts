import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from "vue";

import type { NodePublishSummary } from "../../../shared/contracts/generated/spaces/NodePublishSummary";
import type {
  SpaceNodeExternalIndicator,
  SpaceNodeIndicatorsContext,
} from "../../../shared/contracts/space-node-indicators";
import {
  listNodePublishSummaries,
  listenPublishJobUpdates,
  listenPublishMetricsSyncUpdates,
} from "./publish-ipc";

export function useSpacePublishSummaries(spaceId: () => string | undefined): SpaceNodeIndicatorsContext {
  const items = shallowRef<readonly NodePublishSummary[]>([]);
  let requestSeq = 0;
  let disposed = false;
  let unlistenJob: (() => void) | undefined;
  let unlistenMetrics: (() => void) | undefined;

  async function refresh() {
    const id = spaceId();
    const seq = ++requestSeq;
    if (!id) {
      if (!disposed) items.value = [];
      return;
    }
    try {
      const next = await listNodePublishSummaries({ spaceId: id });
      if (!disposed && seq === requestSeq) items.value = next;
    } catch {
      // Keep previous summaries if the backend query fails transiently.
    }
  }

  const indicatorByNodeId = computed<ReadonlyMap<string, SpaceNodeExternalIndicator>>(() => {
    const map = new Map<string, SpaceNodeExternalIndicator>();
    for (const item of items.value) {
      map.set(item.nodeId, {
        count: item.totalCount,
        hasDrift: item.hasSourceDrift,
        latestActivityAt: item.latestActivityAt,
      });
    }
    return map;
  });

  watch(spaceId, () => void refresh(), { immediate: true });

  onMounted(async () => {
    const jobCleanup = await listenPublishJobUpdates((update) => {
      if (!disposed && (!spaceId() || update.spaceId === spaceId())) void refresh();
    });
    if (disposed) {
      jobCleanup();
      return;
    }
    unlistenJob = jobCleanup;

    const metricsCleanup = await listenPublishMetricsSyncUpdates((update) => {
      if (!disposed && update.phase === "completed") void refresh();
    });
    if (disposed) {
      metricsCleanup();
      return;
    }
    unlistenMetrics = metricsCleanup;
  });

  onBeforeUnmount(() => {
    disposed = true;
    unlistenJob?.();
    unlistenJob = undefined;
    unlistenMetrics?.();
    unlistenMetrics = undefined;
  });

  return { indicatorByNodeId, refresh };
}
