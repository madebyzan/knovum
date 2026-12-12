import { toValue, type MaybeRefOrGetter, type Ref } from "vue";

import type { PdfAnnotationTool, PdfReaderSession } from "./pdf-editor-params";

interface PdfShortcutOptions {
  session: MaybeRefOrGetter<PdfReaderSession | undefined>;
  areaMode: Ref<boolean>;
  findOpen: Ref<boolean>;
  markupOpen: MaybeRefOrGetter<boolean>;
  markupTool: MaybeRefOrGetter<PdfAnnotationTool>;
  selectMarkupTool: (tool: PdfAnnotationTool) => void;
  toggleMarkup: () => void;
}

/** Creates a keydown handler for PDF reader shortcuts (Cmd+F/+/-/0 and Escape). */
export function createPdfReaderShortcutHandler(options: PdfShortcutOptions) {
  const cmdActions: Record<string, () => void> = {
    f: () => {
      options.findOpen.value = true;
    },
    "=": () => toValue(options.session)?.zoom(1),
    "+": () => toValue(options.session)?.zoom(1),
    "-": () => toValue(options.session)?.zoom(-1),
    "0": () => toValue(options.session)?.resetFit(),
  };

  return function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      if (options.areaMode.value) options.areaMode.value = false;
      else if (toValue(options.markupOpen)) {
        if (toValue(options.markupTool) !== "none") options.selectMarkupTool("none");
        else options.toggleMarkup();
      }
      return;
    }
    if (!(event.metaKey || event.ctrlKey)) return;
    const action = cmdActions[event.key.toLowerCase()];
    if (!action) return;
    event.preventDefault();
    action();
  };
}
