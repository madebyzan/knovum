import { partition } from "es-toolkit";

import type { FileDrop } from "../../../../foundation/desktop/file-drop";
import { i18n } from "../../../../foundation/i18n/instance";
import { importJsonCanvasPath, isJsonCanvasPath } from "../../canvas-exchange/transfer";
import type { CanvasPoint } from "../../canvas/core/contracts/canvas-editor-port";
import { useSpaceStore } from "../../session/space-store";
import { importSpaceBatch } from "./import-batch";
import { spaceImportContext } from "./import-context";

export async function importDroppedFiles(payload: FileDrop, origin: CanvasPoint) {
  const store = useSpaceStore();
  if (!store.workbench.canvas) return;
  const spaceId = store.activeSpaceId;
  if (!spaceId) return;
  const [canvasPaths, assetPaths] = partition(payload.paths, isJsonCanvasPath);
  const assetFailures = await importDroppedAssets(spaceId, assetPaths, origin);
  const canvasFailures = await importDroppedCanvases(spaceId, canvasPaths);
  throwImportFailures(assetFailures.concat(canvasFailures));
}

async function importDroppedAssets(spaceId: string, paths: string[], origin: CanvasPoint) {
  if (!paths.length) return [];
  const store = useSpaceStore();
  const outcomes = await importSpaceBatch({
    context: spaceImportContext(),
    spaceId,
    requests: paths.map((path) => ({ key: path, path, sourceAccess: "scoped" as const })),
    origin,
    labels: {
      title: i18n.global.t("spaces.importExport.progress.resource"),
      preparing: i18n.global.t("spaces.importExport.progress.preparing"),
    },
  });
  const added = outcomes.flatMap((outcome) => (outcome.status === "imported" ? outcome.nodes : []));
  if (store.activeSpaceId === spaceId && added.length) store.requestReveal(added.map((node) => node.id));
  return outcomes.flatMap((outcome) => (outcome.status === "failed" ? [outcome.error] : []));
}

async function importDroppedCanvases(spaceId: string, paths: string[]) {
  const outcomes = await Promise.allSettled(paths.map((path) => importJsonCanvasPath(spaceId, path)));
  return outcomes.flatMap((outcome) => (outcome.status === "rejected" ? [outcome.reason] : []));
}

function throwImportFailures(failures: unknown[]) {
  if (!failures.length) return;
  if (failures.length === 1) throw failures[0];
  throw new AggregateError(failures, i18n.global.t("spaces.importExport.import.failed"));
}
