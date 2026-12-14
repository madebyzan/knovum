import { extname } from "pathe";

import type { SpaceNodePayload } from "../model/nodes/node-payload";

export type SpaceFilePresentation =
  | "pdf"
  | "document"
  | "spreadsheet"
  | "tabular-data"
  | "presentation"
  | "generic";

export function fileExtension(name: string) {
  return extname(name).replace(/^\./, "").toLowerCase();
}

export function classifyFilePresentation(name: string): SpaceFilePresentation {
  const extension = fileExtension(name);
  if (extension === "pdf") return "pdf";
  if (extension === "doc" || extension === "docx") return "document";
  if (extension === "xls" || extension === "xlsx") return "spreadsheet";
  if (extension === "csv" || extension === "tsv") return "tabular-data";
  if (extension === "ppt" || extension === "pptx") return "presentation";
  return "generic";
}

export function usesDocumentPreview(presentation: SpaceFilePresentation) {
  return (
    presentation === "pdf" ||
    presentation === "document" ||
    presentation === "spreadsheet" ||
    presentation === "presentation"
  );
}

const BROWSER_NATIVE_IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif", "svg", "bmp"]);

/** Whether WKWebView/Chromium decodes `name` natively without needing an OS thumbnail fallback. */
export function isBrowserNativeImage(name: string): boolean {
  return BROWSER_NATIVE_IMAGE_EXTENSIONS.has(fileExtension(name));
}

/** The bytes the in-app reader opens, for a node that holds a PDF. */
export function pdfDocumentPath(payload: SpaceNodePayload): string | undefined {
  return payload.kind === "file" && classifyFilePresentation(payload.fileName) === "pdf"
    ? payload.assetPath
    : undefined;
}
