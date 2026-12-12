import type { Extension } from "@tiptap/core";
import { FileHandler } from "@tiptap/extension-file-handler";
import { FindAndReplace } from "@tiptap/extension-find-and-replace";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";

import {
  insertSpaceTiptapImages,
  TIPTAP_IMAGE_MIME_TYPES,
  type SpaceTiptapImageEditor,
} from "../rich-text/tiptap-images";
import type { MathEditTarget } from "../rich-text/tiptap-math";
import {
  createCanvasTextSchema,
  createRichTextSchemaExtensions,
  type SpaceTiptapNodeViews,
} from "../rich-text/tiptap-schema";
import type { WikiLinkSchemaResolvers } from "../rich-text/tiptap-wikilink";
import { BlockKeyboardReorder } from "./tiptap-block-actions";
import { BlockMenuHighlight } from "./tiptap-block-highlight";
import { createGroundedCitationExtension } from "./tiptap-citations";
import { EditingResponder } from "./tiptap-editing-responder";
import { createEditorErgonomicsExtension } from "./tiptap-editor-ergonomics";
import { MarkdownPaste } from "./tiptap-markdown-paste";
import { ReasoningTrace } from "./tiptap-reasoning-trace";

type ImageErrorHandler = (error: unknown) => void;

export { createCanvasTextSchema, type SpaceTiptapNodeViews };

export interface SpaceTiptapExtensionExtras {
  readonly nodeViews?: SpaceTiptapNodeViews;
  readonly slashExtension?: Extension;
  readonly emojiExtension?: Extension;
  readonly wikilinkExtension?: Extension;
  readonly wikiLinkResolvers?: WikiLinkSchemaResolvers;
  readonly onOpenAi?: () => void;
  readonly onFocusTitle?: () => void;
  readonly onEditMath?: (target: MathEditTarget) => void;
  readonly mathPlaceholders?: { readonly block?: string; readonly inline?: string };
}

function createPlaceholderExtension(placeholder: string) {
  return Placeholder.configure({
    showOnlyCurrent: true,
    showOnlyWhenEditable: true,
    placeholder: ({ node }) => {
      if (node.type.name === "heading") return `H${String(node.attrs.level ?? 1)}`;
      if (node.type.name === "paragraph") return placeholder;
      return "";
    },
  });
}

function createMarkdownExtensions() {
  return [
    Markdown.configure({
      indentation: { style: "space", size: 2 },
      markedOptions: { gfm: true, breaks: false },
    }),
    MarkdownPaste,
  ];
}

export function createSpaceTiptapExtensions(
  placeholder: string,
  onImageError: ImageErrorHandler,
  openCitation: (index: number) => void,
  extras: SpaceTiptapExtensionExtras = {},
) {
  const handleImages = (editor: SpaceTiptapImageEditor, files: File[], position?: number) => {
    void insertSpaceTiptapImages(editor, files, position).catch(onImageError);
  };
  return [
    EditingResponder,
    ...createRichTextSchemaExtensions({
      includeColor: false,
      interactiveSurface: true,
      nodeViews: extras.nodeViews,
      onEditMath: extras.onEditMath,
      mathPlaceholders: extras.mathPlaceholders,
      wikiLinkResolvers: extras.wikiLinkResolvers,
    }),
    BlockKeyboardReorder,
    BlockMenuHighlight,
    createEditorErgonomicsExtension(extras.onOpenAi, extras.onFocusTitle),
    ...(extras.slashExtension ? [extras.slashExtension] : []),
    ...(extras.emojiExtension ? [extras.emojiExtension] : []),
    ...(extras.wikilinkExtension ? [extras.wikilinkExtension] : []),
    FileHandler.configure({
      allowedMimeTypes: TIPTAP_IMAGE_MIME_TYPES,
      consumePasteEvent: true,
      onDrop: (editor, files, position) => handleImages(editor, files, position),
      onPaste: (editor, files) => handleImages(editor, files),
    }),
    ...createMarkdownExtensions(),
    FindAndReplace.configure({ searchDebounceMs: 120, injectCSS: false }),
    createPlaceholderExtension(placeholder),
    ReasoningTrace,
    createGroundedCitationExtension(openCitation),
  ];
}

export function createCanvasTextExtensions(placeholder: string, kind: "note" | "text" = "text") {
  return [
    EditingResponder,
    ...createRichTextSchemaExtensions({ includeColor: kind === "text", interactiveSurface: false }),
    ...createMarkdownExtensions(),
    createPlaceholderExtension(placeholder),
  ];
}
