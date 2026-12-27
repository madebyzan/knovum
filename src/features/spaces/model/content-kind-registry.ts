import type { SpaceNodeKind } from "./nodes/node-payload";

export type ReadingSurfaceKey =
  | "pdf"
  | "word"
  | "slides"
  | "markdown"
  | "website"
  | "media"
  | "image"
  | "code"
  | "object"
  | "spreadsheet"
  | "document";

export interface ContentKindDescriptor {
  readonly surface: ReadingSurfaceKey;
  readonly nodeKinds: readonly SpaceNodeKind[];
  readonly supportsCitations: boolean;
}

export const CONTENT_KIND_DESCRIPTORS: Readonly<Record<ReadingSurfaceKey, ContentKindDescriptor>> = {
  pdf: { surface: "pdf", nodeKinds: ["file"], supportsCitations: true },
  word: { surface: "word", nodeKinds: ["file"], supportsCitations: true },
  slides: { surface: "slides", nodeKinds: ["file"], supportsCitations: false },
  markdown: { surface: "markdown", nodeKinds: ["markdown", "note"], supportsCitations: false },
  website: { surface: "website", nodeKinds: ["website"], supportsCitations: false },
  media: { surface: "media", nodeKinds: ["video", "audio"], supportsCitations: false },
  image: { surface: "image", nodeKinds: ["image"], supportsCitations: false },
  code: { surface: "code", nodeKinds: ["code"], supportsCitations: false },
  object: { surface: "object", nodeKinds: ["object"], supportsCitations: false },
  spreadsheet: { surface: "spreadsheet", nodeKinds: ["file"], supportsCitations: false },
  document: {
    surface: "document",
    nodeKinds: ["file", "markdown", "note", "website", "video", "audio", "image", "code"],
    supportsCitations: false,
  },
};

const READER_KIND_TO_SURFACE: Readonly<Record<string, ReadingSurfaceKey>> = {
  pdf: "pdf",
  word: "word",
  slides: "slides",
  markdown: "markdown",
  note: "markdown",
  website: "website",
  media: "media",
  image: "image",
  code: "code",
  object: "object",
};

export function resolveReadingSurfaceKey(
  readerKind: string,
  nodeKind: SpaceNodeKind,
  options: { readonly hasPdfPath: boolean; readonly isSpreadsheet: boolean },
): ReadingSurfaceKey {
  const mapped = READER_KIND_TO_SURFACE[readerKind];
  if (mapped === "pdf") {
    return options.hasPdfPath ? "pdf" : "document";
  }
  if (mapped && CONTENT_KIND_DESCRIPTORS[mapped].nodeKinds.includes(nodeKind)) {
    return mapped;
  }
  return options.isSpreadsheet ? "spreadsheet" : "document";
}
