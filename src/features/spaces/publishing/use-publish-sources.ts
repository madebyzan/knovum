import { ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { stageMermaidDiagramsForSources } from "./diagram-staging";
import { collectPublishSources } from "./publish-ipc";
import {
  createSourceInclusion,
  mergeCollectedSources,
  reorderSourceItems,
  type SourceInclusionState,
} from "./source-inclusion";

export function usePublishSources(options: {
  spaceId: () => string;
  onReset: () => void;
  onChanged: () => void;
}) {
  const sources = ref<SourceInclusionState[]>([]);
  const loadingSources = ref(false);
  const sourceError = ref<string | null>(null);
  const diagramAssets = ref<Map<string, StagedPublishAsset>>(new Map());
  let hydrationEpoch = 0;
  let sourceEpoch = 0;

  async function hydrateDiagramAssets() {
    const epoch = ++hydrationEpoch;
    const staged = await stageMermaidDiagramsForSources(sources.value);
    if (epoch !== hydrationEpoch) return;
    diagramAssets.value = staged;
    if (staged.size > 0) options.onChanged();
  }

  async function initializeForNodes(nodeIds: readonly string[], afterInit: () => Promise<void>) {
    const spaceId = options.spaceId();
    if (!spaceId || nodeIds.length === 0) return;
    const epoch = ++sourceEpoch;
    loadingSources.value = true;
    sourceError.value = null;
    try {
      const collected = await collectPublishSources({ spaceId, nodeIds: [...nodeIds] });
      if (epoch !== sourceEpoch) return;
      sources.value = collected.map(createSourceInclusion);
      hydrationEpoch += 1;
      diagramAssets.value = new Map();
      options.onReset();
      void hydrateDiagramAssets();
      await afterInit();
    } catch (caught) {
      if (epoch === sourceEpoch) sourceError.value = getErrorMessage(caught);
    } finally {
      if (epoch === sourceEpoch) loadingSources.value = false;
    }
  }

  async function addSourceNodes(extraNodeIds: readonly string[]) {
    const existing = new Set(sources.value.map((s) => s.node.nodeId));
    const toFetch = extraNodeIds.filter((id) => !existing.has(id));
    if (toFetch.length === 0) return;
    const epoch = sourceEpoch;
    const collected = await collectPublishSources({ spaceId: options.spaceId(), nodeIds: toFetch });
    if (epoch !== sourceEpoch) return;
    const next = mergeCollectedSources(sources.value, collected);
    if (!next) return;
    sources.value = next;
    options.onChanged();
    void hydrateDiagramAssets();
  }

  function removeSourceNode(nodeId: string) {
    if (sources.value.length <= 1) return;
    sources.value = sources.value.filter((item) => item.node.nodeId !== nodeId);
    options.onChanged();
  }

  function reorderSources(fromIndex: number, toIndex: number) {
    const next = reorderSourceItems(sources.value, fromIndex, toIndex);
    if (!next) return;
    sources.value = next;
    options.onChanged();
  }

  return {
    sources,
    loadingSources,
    sourceError,
    diagramAssets,
    getEpoch: () => sourceEpoch,
    initializeForNodes,
    addSourceNodes,
    removeSourceNode,
    reorderSources,
  };
}
