import { computed, toValue, type MaybeRefOrGetter } from "vue";

import type { ExportTarget } from "../../assets/export/target";
import { useExportRun } from "../../assets/export/use-export-run";
import type { CanvasSelectionProductState } from "../../canvas/host/presentation/selection/selection-product-state";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useSpaceStore } from "../../session/space-store";
import { selectionExportTarget } from "../batch";
import { SECTION_EXPORT_FORMATS, nodeExportFormats } from "../formats";
import { exportSpaceNode } from "../node";
import { exportSpaceSection } from "../section";

/**
 * Exporting is two steps: the bar offers the formats the selection admits, then
 * writes the one that was chosen into a destination the person picks.
 */
export function useCanvasSelectionExport(
  state: MaybeRefOrGetter<CanvasSelectionProductState>,
  selectedNodes: MaybeRefOrGetter<readonly SpaceCanvasNode[]>,
) {
  const store = useSpaceStore();
  const runExport = useExportRun();

  const target = computed<ExportTarget | undefined>(() => {
    const spaceId = store.activeSpaceId;
    const currentState = toValue(state);
    const nodes = toValue(selectedNodes);
    const sectionId = currentState.section?.id;
    const content = [...currentState.content];
    const batch = spaceId && content.length ? selectionExportTarget(spaceId, content) : undefined;
    if (sectionId) return sectionTarget(sectionId, batch);
    if (content.length > 1 || nodes.length !== 1) return batch;
    const node = nodes.length === 1 ? nodes[0] : undefined;
    if (!spaceId || !node) return undefined;
    return {
      key: `node:${spaceId}:${node.id}`,
      formats: () => nodeExportFormats(spaceId, node),
      save: (format, onStart) => exportSpaceNode(spaceId, node, format, { onStart }),
    };
  });

  function sectionTarget(sectionId: string, batch: ExportTarget | undefined): ExportTarget {
    return {
      key: `section:${sectionId}:${batch?.key ?? "empty"}`,
      formats: async () => {
        const members = await batch?.formats();
        return {
          formats: [
            ...SECTION_EXPORT_FORMATS.formats,
            ...(members?.formats.filter((format) => format !== "json") ?? []),
          ],
          unavailable: null,
        };
      },
      save: (format, onStart) =>
        format === "json"
          ? exportSpaceSection(store.editSnapshot, store.nodes, sectionId)
          : batch!.save(format, onStart),
    };
  }

  async function run(format: string) {
    if (target.value) await runExport(target.value, format);
  }

  return { target, run };
}
