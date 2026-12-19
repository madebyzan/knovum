import { shallowRef } from "vue";

import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_INK_COLOR,
} from "../../../../canvas/host/annotations/annotation-palette";
import type { PdfAnnotationTool } from "../pdf-editor-params";

/** Owns persistent non-destructive PDF annotation bar tool, color, and ink stroke width state. */
export function usePdfMarkup() {
  const open = shallowRef(false);
  const tool = shallowRef<PdfAnnotationTool>("none");
  const highlightColor = shallowRef<string>(DEFAULT_HIGHLIGHT_COLOR);
  const inkColor = shallowRef<string>(DEFAULT_INK_COLOR);
  const inkWidth = shallowRef(4);

  function selectTool(next: PdfAnnotationTool) {
    tool.value = next;
  }

  function toggle() {
    open.value = !open.value;
    tool.value = open.value ? "highlight" : "none";
  }

  function reset() {
    open.value = false;
    tool.value = "none";
  }

  function setHighlightColor(hex: string) {
    highlightColor.value = hex;
  }

  function setInkColor(hex: string) {
    inkColor.value = hex;
  }

  function setInkWidth(width: number) {
    inkWidth.value = width;
  }

  return {
    open,
    tool,
    highlightColor,
    inkColor,
    inkWidth,
    selectTool,
    toggle,
    reset,
    setHighlightColor,
    setInkColor,
    setInkWidth,
  };
}

export type PdfMarkupState = ReturnType<typeof usePdfMarkup>;
