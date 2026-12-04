import type { FileDrop } from "../../../../foundation/desktop/file-drop/events";
import { i18n } from "../../../../foundation/i18n/instance";
import type { CanvasPoint } from "../../canvas/core/contracts/canvas-editor-port";
import { useSpaceStore } from "../../session/space-store";
import { importSpaceBatch } from "./import-batch";
import { spaceImportContext } from "./import-context";

export async function importDroppedFiles(payload: FileDrop, origin: CanvasPoint) {
  const store = useSpaceStore();
  if (!store.workbench.canvas) return;
  const spaceId = store.activeSpaceId;
  if (!spaceId) return;
  const labels = {
    title: i18n.global.t("spaces.importExport.progress.resource"),
    preparing: i18n.global.t("spaces.importExport.progress.preparing"),
  };
  const outcomes = await importSpaceBatch({
    context: spaceImportContext(),
    spaceId,
    requests: payload.paths.map((path) => ({ key: path, path, sourceAccess: "scoped" as const })),
    origin,
    labels,
  });
  const added = outcomes.flatMap((outcome) => (outcome.status === "imported" ? outcome.nodes : []));
  if (store.activeSpaceId === spaceId && added.length) store.requestReveal(added.map((node) => node.id));
  const failures = outcomes.filter((outcome) => outcome.status === "failed");
  if (failures.length) {
    if (failures.length === 1) throw failures[0]!.error;
    throw new AggregateError(
      failures.map(({ error }) => error),
      i18n.global.t("spaces.importExport.import.failed"),
    );
  }
}
