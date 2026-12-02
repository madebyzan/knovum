import type { Ref, ShallowRef } from "vue";

import type { PdfAnnotationTool, PdfReaderSession } from "./pdf-editor-params";

interface PdfShortcutOptions {
  session: Readonly<ShallowRef<PdfReaderSession | undefined>>;
  areaMode: Ref<boolean>;
  findOpen: Ref<boolean>;
  markupOpen: Readonly<Ref<boolean>>;
  markupTool: Readonly<Ref<PdfAnnotationTool>>;
  selectMarkupTool: (tool: PdfAnnotationTool) => void;
  toggleMarkup: () => void;
}

/** Creates a keydown handler for PDF reader shortcuts (Cmd+F/+/-/0 and Escape). */
export function createPdfReaderShortcutHandler(options: PdfShortcutOptions) {
  const cmdActions: Record<string, () => void> = {
    f: () => {
      options.findOpen.value = true;
    },
    "=": () => options.session.value?.zoom(1),
    "+": () => options.session.value?.zoom(1),
    "-": () => options.session.value?.zoom(-1),
    "0": () => options.session.value?.resetFit(),
  };

  return function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      if (options.areaMode.value) options.areaMode.value = false;
      else if (options.markupOpen.value) {
        if (options.markupTool.value !== "none") options.selectMarkupTool("none");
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
