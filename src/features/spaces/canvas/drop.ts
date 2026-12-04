import { partition } from "es-toolkit";

import type { FileDrop } from "../../../foundation/file-drop/events";
import { i18n } from "../../../foundation/i18n/instance";
import { importSpaceBatch } from "../assets/import-batch";
import { spaceImportContext } from "../assets/import-context";
import { importJsonCanvasPath, isJsonCanvasPath } from "../canvas-exchange/transfer";
import { useSpaceStore } from "../session/space-store";
import type { CanvasPoint } from "./contracts/canvas-editor-port";

export async function importDroppedFiles(payload: FileDrop, origin: CanvasPoint) {
  const store = useSpaceStore();
  if (!store.workbench.canvas) return;
  const spaceId = store.activeSpaceId;
  if (!spaceId) return;
  const [canvasPaths, assetPaths] = partition(payload.paths, isJsonCanvasPath);
  const assetFailures = await importDroppedAssets(spaceId, assetPaths, origin);
  const canvasFailures = await importDroppedCanvases(canvasPaths);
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

async function importDroppedCanvases(paths: string[]) {
  const failures: unknown[] = [];
  for (const path of paths) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Each import commits against the edit revision the previous one produced.
    await importJsonCanvasPath(path).catch((error: unknown) => failures.push(error));
  }
  return failures;
}

function throwImportFailures(failures: unknown[]) {
  if (!failures.length) return;
  if (failures.length === 1) throw failures[0];
  throw new AggregateError(failures, i18n.global.t("spaces.importExport.import.failed"));
}
