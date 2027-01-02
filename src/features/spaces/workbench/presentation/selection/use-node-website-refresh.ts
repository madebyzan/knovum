import { computed, shallowRef, toValue, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import { toast } from "../../../../../shared/ui/toast";
import { useNodeOperationGate } from "../../../canvas/host/use-node-operation-gate";
import { refreshSavedWebsite } from "../../../ingestion/websites/capture";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import { useSpaceStore } from "../../../session/space-store";

export interface NodeWebsiteRefreshAction {
  labelKey: "spaces.importExport.website.refresh" | "common.retry";
  busy: boolean;
  run: () => Promise<void>;
}

/** Re-fetches a saved website's title, summary and cover from its action bar. */
export function useNodeWebsiteRefresh(node: MaybeRefOrGetter<SpaceCanvasNode | undefined>) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const operations = useNodeOperationGate();
  const requesting = shallowRef(false);
  async function run() {
    const target = toValue(node);
    const activeSpaceId = store.activeSpaceId;
    if (target?.data.kind !== "website" || !target.data.url || !activeSpaceId || requesting.value) return;
    requesting.value = true;
    try {
      await refreshSavedWebsite(
        {
          activeSpaceId,
          nodes: store.nodes,
          addContent: store.addContent,
          saveNodeContentForSpace: store.saveNodeContentForSpace,
        },
        target.id,
        target.data.url,
      );
    } catch (error) {
      toast.error(t("spaces.importExport.website.refreshFailed"), { description: getErrorMessage(error) });
    } finally {
      requesting.value = false;
    }
  }
  return computed<NodeWebsiteRefreshAction | undefined>(() => {
    const data = toValue(node)?.data;
    if (data?.kind !== "website" || !data.url || !operations.allows("edit")) return undefined;
    return {
      labelKey: data.metadataState === "failed" ? "common.retry" : "spaces.importExport.website.refresh",
      busy: requesting.value || data.metadataState === "loading",
      run,
    };
  });
}
