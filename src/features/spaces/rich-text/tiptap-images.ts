import { Image } from "@tiptap/extension-image";
import { VueNodeViewRenderer, type Editor } from "@tiptap/vue-3";
import type { Component } from "vue";

import { toDesktopAssetUrl } from "../../../foundation/desktop/asset-url";
import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { removeSpaceAssets } from "../assets/asset-operations";

function isImageNodeInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement && Boolean(target.closest("input, textarea, button, [data-image-caption]"))
  );
}

export function createSpaceImageExtension(mode: "interactive" | "static", nodeView?: Component) {
  const interactive = mode === "interactive";
  return Image.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        assetPath: { default: null, rendered: false },
        width: { default: null },
        height: { default: null },
        src: {
          default: null,
          renderHTML: (attributes) => ({
            src: attributes.assetPath ? toDesktopAssetUrl(attributes.assetPath) : attributes.src,
          }),
        },
      };
    },
    ...(interactive && nodeView
      ? {
          addNodeView: () =>
            VueNodeViewRenderer(nodeView, {
              stopEvent: ({ event }) => isImageNodeInteractiveTarget(event.target),
              ignoreMutation: () => true,
            }),
        }
      : {}),
  }).configure({
    allowBase64: false,
    inline: false,
  });
}

const TIPTAP_IMAGE_EXTENSIONS = {
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export const TIPTAP_IMAGE_MIME_TYPES = Object.keys(TIPTAP_IMAGE_EXTENSIONS);
const TIPTAP_IMAGE_DIALOG_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"];
const MAX_EDITOR_IMAGE_BYTES = 20 * 1024 * 1024;

export type ImageContent = { type: "image"; attrs: { src: string; alt: string; assetPath: string } };
export type SpaceTiptapImageEditor = Pick<Editor, "chain" | "isDestroyed">;

export async function chooseSpaceTiptapImages(
  editor: SpaceTiptapImageEditor,
  commit?: (items: readonly ImageContent[]) => boolean,
): Promise<boolean> {
  const selected = await openDesktopFileDialog({
    multiple: true,
    directory: false,
    filters: [{ name: "Images", extensions: TIPTAP_IMAGE_DIALOG_EXTENSIONS }],
  });
  if (!selected || editor.isDestroyed) return false;
  const paths = Array.isArray(selected) ? selected : [selected];
  await commitImportedImages(editor, paths, (items) => {
    if (!commit) {
      insertImages(editor, items);
      return;
    }
    if (!commit(items)) throw new Error("The editor rejected the image insertion");
  });
  return paths.length > 0;
}

async function commitImportedImages(
  editor: Pick<Editor, "isDestroyed">,
  paths: readonly string[],
  commit: (items: ImageContent[]) => void,
) {
  const content: ImageContent[] = [];
  const importedPaths: string[] = [];
  try {
    assertEditorAlive(editor);
    for (const path of paths) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Imports stay ordered for deterministic editor insertion and rollback.
      const imported = await invokeCommand<string>("plugin:spaces|import_editor_image", { sourcePath: path });
      importedPaths.push(imported);
      assertEditorAlive(editor);
      content.push({
        type: "image",
        attrs: { src: toDesktopAssetUrl(imported), alt: "", assetPath: imported },
      });
    }
    assertEditorAlive(editor);
    commit(content);
  } catch (error) {
    try {
      await removeSpaceAssets(importedPaths);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Image insertion failed and staged images could not be removed",
        { cause: error },
      );
    }
    throw error;
  }
}

export async function insertSpaceTiptapImagePaths(
  editor: SpaceTiptapImageEditor,
  paths: readonly string[],
  position?: number,
) {
  await commitImportedImages(editor, paths, (content) => insertImages(editor, content, position));
}

export async function insertSpaceTiptapImages(
  editor: SpaceTiptapImageEditor,
  files: File[],
  position?: number,
) {
  const content: ImageContent[] = [];
  const savedPaths: string[] = [];
  try {
    assertEditorAlive(editor);
    for (const file of files) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Saves stay ordered for deterministic editor insertion and rollback.
      const image = await saveSpaceTiptapImage(file);
      savedPaths.push(image.assetPath);
      assertEditorAlive(editor);
      content.push({ type: "image", attrs: { ...image, alt: "" } });
    }
    assertEditorAlive(editor);
    insertImages(editor, content, position);
  } catch (error) {
    try {
      await removeSpaceAssets(savedPaths);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Image insertion failed and persisted images could not be removed",
        { cause: error },
      );
    }
    throw error;
  }
}

async function saveSpaceTiptapImage(file: File) {
  if (!TIPTAP_IMAGE_EXTENSIONS[file.type as keyof typeof TIPTAP_IMAGE_EXTENSIONS]) {
    throw new Error(`Unsupported image type: ${file.type || "unknown"}`);
  }
  if (file.size <= 0 || file.size > MAX_EDITOR_IMAGE_BYTES) {
    throw new Error("Editor images must be between 1 byte and 20 MiB");
  }
  const assetPath = await invokeCommand<string>("plugin:spaces|save_editor_image", {
    bytes: Array.from(new Uint8Array(await file.arrayBuffer())),
    mimeType: file.type,
  });
  return { assetPath, src: toDesktopAssetUrl(assetPath) };
}

function insertImages(editor: SpaceTiptapImageEditor, content: ImageContent[], position?: number) {
  if (!content.length) return;
  const chain = editor.chain().focus();
  const inserted =
    position === undefined
      ? chain.insertContent(content).run()
      : chain.insertContentAt(position, content).run();
  if (!inserted) throw new Error("The editor rejected the image insertion");
}

function assertEditorAlive(editor: Pick<Editor, "isDestroyed">) {
  if (editor.isDestroyed) throw new Error("The editor was closed before image import completed");
}
