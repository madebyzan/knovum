import { shallowRef } from "vue";

import { SECTION_DEFAULT_SIZE } from "../../../model/structure/section-dimensions";
import { sectionDrawFrame } from "../../../structure/section-draw-candidates";
import type { CanvasPoint, CanvasRect } from "../../core/contracts/canvas-editor-port";

interface CanvasCreationSessionOptions {
  createTextNode(kind: "note" | "text", point: CanvasPoint): Promise<void>;
  createSection(frame: CanvasRect): Promise<void>;
  reportError(error: unknown): void;
}

/** Coordinates section draw drafts and single-flight canvas node creation gestures. */
export function createCanvasCreationSession(options: CanvasCreationSessionOptions) {
  const sectionDraft = shallowRef<CanvasRect>();
  let sectionOrigin: CanvasPoint | undefined;
  let creating = false;

  function runCreation(operation: () => Promise<void>) {
    creating = true;
    void operation()
      .catch(options.reportError)
      .finally(() => {
        creating = false;
      });
  }

  return {
    sectionDraft,
    isDrawingSection: () => sectionOrigin !== undefined,
    isCreating: () => creating,
    beginSection(point: CanvasPoint) {
      sectionOrigin = { ...point };
      sectionDraft.value = { ...point, ...SECTION_DEFAULT_SIZE };
    },
    updateSection(point: CanvasPoint): boolean {
      if (!sectionOrigin) return false;
      sectionDraft.value = sectionDrawFrame(sectionOrigin, point);
      return true;
    },
    finishSection() {
      const frame = sectionDraft.value;
      sectionOrigin = undefined;
      sectionDraft.value = undefined;
      if (!frame || creating) return;
      runCreation(() => options.createSection(frame));
    },
    cancelSection() {
      sectionOrigin = undefined;
      sectionDraft.value = undefined;
    },
    createTextAt(kind: "note" | "text", point: CanvasPoint) {
      if (creating) return;
      runCreation(() => options.createTextNode(kind, point));
    },
  };
}
