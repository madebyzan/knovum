import { partition } from "es-toolkit";

import type { FileDrop } from "../../../foundation/file-drop/events";
import { i18n } from "../../../foundation/i18n/instance";
import { importSpaceBatch } from "../assets/import-batch";
import { spaceImportContext } from "../assets/import-context";
import { importJsonCanvasPaths, isJsonCanvasPath } from "../canvas-exchange/transfer";
import { useSpaceStore } from "../session/space-store";
import type { CanvasPoint } from "./contracts/canvas-editor-port";

export async function importDroppedFiles(payload: FileDrop, origin: CanvasPoint) {
  const store = useSpaceStore();
  if (!store.workbench.canvas) return;
  const spaceId = store.activeSpaceId;
  if (!spaceId) return;
  const [canvasPaths, assetPaths] = partition(payload.paths, isJsonCanvasPath);
  const labels = {
    title: i18n.global.t("spaces.importExport.progress.resource"),
    preparing: i18n.global.t("spaces.importExport.progress.preparing"),
  };
  const outcomes = await importSpaceBatch({
    context: spaceImportContext(),
    spaceId,
    requests: assetPaths.map((path) => ({ key: path, path, sourceAccess: "scoped" as const })),
    origin,
    labels,
  });
  const added = outcomes.flatMap((outcome) => (outcome.status === "imported" ? outcome.nodes : []));
  if (store.activeSpaceId === spaceId && added.length) store.requestReveal(added.map((node) => node.id));
  const failures = [
    ...outcomes.flatMap((outcome) => (outcome.status === "failed" ? [outcome.error] : [])),
    ...(await importJsonCanvasPaths(canvasPaths)),
  ];
  if (failures.length) {
    if (failures.length === 1) throw failures[0];
    throw new AggregateError(failures, i18n.global.t("spaces.importExport.import.failed"));
  }
}
