import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode, Schema } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";

import type { EditorialSplitSide } from "../../../shared/rich-content/markdown/editorial-split";
import { parseImageGroupCaption } from "../../../shared/rich-content/markdown/image-group-layout";
import { isVideoMediaUrl } from "../../../shared/rich-content/markdown/media";
import type { ImageContent } from "../rich-text/tiptap-images";

interface TopLevelBlock {
  readonly node: ProseMirrorNode;
  readonly pos: number;
}

export interface MergeableImageRun {
  readonly from: number;
  readonly to: number;
  readonly images: readonly ProseMirrorNode[];
}

function isEmptyParagraph(node: ProseMirrorNode): boolean {
  return node.type.name === "paragraph" && node.textContent.trim().length === 0 && node.childCount === 0;
}

function isStandalonePicture(node: ProseMirrorNode): boolean {
  if (node.type.name !== "image") return false;
  const mediaPath = String(node.attrs.assetPath || node.attrs.src || "");
  return !isVideoMediaUrl(mediaPath);
}

function isImageLayoutBlock(node: ProseMirrorNode): boolean {
  return isStandalonePicture(node) || node.type.name === "imageGroup";
}

function isBridgeable(node: ProseMirrorNode): boolean {
  return isImageLayoutBlock(node) || isEmptyParagraph(node);
}

function extractImagesFromBlock(node: ProseMirrorNode): ProseMirrorNode[] {
  if (isStandalonePicture(node)) return [node];
  if (node.type.name !== "imageGroup") return [];
  const list: ProseMirrorNode[] = [];
  node.forEach((child) => {
    if (child.type.name === "image") list.push(child);
  });
  return list;
}

function topLevelBlocks(doc: ProseMirrorNode): TopLevelBlock[] {
  const blocks: TopLevelBlock[] = [];
  doc.forEach((node, offset) => blocks.push({ node, pos: offset }));
  return blocks;
}

function expandRunBounds(blocks: readonly TopLevelBlock[], centerIndex: number): [number, number] {
  let start = centerIndex;
  while (start > 0 && isBridgeable(blocks[start - 1]!.node)) start -= 1;
  let end = centerIndex;
  while (end < blocks.length - 1 && isBridgeable(blocks[end + 1]!.node)) end += 1;
  while (start < centerIndex && isEmptyParagraph(blocks[start]!.node)) start += 1;
  while (end > centerIndex && isEmptyParagraph(blocks[end]!.node)) end -= 1;
  return [start, end];
}

/** Finds a consecutive run of images / image groups around `pos`, bridging empty paragraphs. */
export function findMergeableImageRun(doc: ProseMirrorNode, pos: number): MergeableImageRun | null {
  const blocks = topLevelBlocks(doc);
  const centerIndex = blocks.findIndex((block) => block.pos === pos);
  if (centerIndex === -1 || !isImageLayoutBlock(blocks[centerIndex]!.node)) return null;

  const [start, end] = expandRunBounds(blocks, centerIndex);
  const images = blocks.slice(start, end + 1).flatMap((block) => extractImagesFromBlock(block.node));
  if (images.length < 2) return null;
  const first = blocks[start]!;
  const last = blocks[end]!;
  return { from: first.pos, to: last.pos + last.node.nodeSize, images };
}

/** Merges the surrounding run of adjacent images (bridging blank paragraphs) into a live gallery. */
export function mergeAdjacentImagesIntoGroup(editor: Editor, getPos: () => number | undefined): boolean {
  const pos = getPos();
  if (pos === undefined || editor.isDestroyed) return false;
  const groupType = editor.state.schema.nodes.imageGroup;
  if (!groupType) return false;
  const run = findMergeableImageRun(editor.state.doc, pos);
  if (!run) return false;
  const nextGroup = groupType.create({ layout: "auto" }, run.images);
  editor.view.dispatch(editor.state.tr.replaceWith(run.from, run.to, nextGroup));
  return true;
}

function buildInitialSplitProse(schema: Schema, rawAlt: string): ProseMirrorNode[] {
  const paragraph = schema.nodes.paragraph!;
  const heading = schema.nodes.heading;
  const { title, description } = parseImageGroupCaption(rawAlt);
  const blocks: ProseMirrorNode[] = [];
  if (title && heading) blocks.push(heading.create({ level: 3 }, schema.text(title)));
  else if (title) blocks.push(paragraph.create(null, schema.text(title)));
  if (description) blocks.push(paragraph.create(null, schema.text(description)));
  return blocks.length ? blocks : [paragraph.create()];
}

function resolveSingleImage(node: ProseMirrorNode): ProseMirrorNode | null {
  if (node.type.name === "image") return node;
  if (node.type.name === "imageGroup" && node.childCount === 1) {
    return node.firstChild?.type.name === "image" ? node.firstChild : null;
  }
  return null;
}

function createEditorialSplitNode(
  schema: Schema,
  sourceImage: ProseMirrorNode,
  side: EditorialSplitSide,
): ProseMirrorNode | null {
  const splitType = schema.nodes.editorialSplit;
  if (!splitType) return null;
  const src = String(sourceImage.attrs.src ?? "");
  const assetPath = sourceImage.attrs.assetPath ?? null;
  const prose = buildInitialSplitProse(schema, String(sourceImage.attrs.alt ?? ""));
  return splitType.create({ src, assetPath, alt: "", side }, prose);
}

/** Converts a standalone image (or 1-image group) into a rich-text two-column editorial split block. */
export function convertImageToEditorialSplit(
  editor: Editor,
  getPos: () => number | undefined,
  side: EditorialSplitSide,
): boolean {
  const pos = getPos();
  if (pos === undefined || editor.isDestroyed) return false;
  const node = editor.state.doc.nodeAt(pos);
  const sourceImage = node ? resolveSingleImage(node) : null;
  const splitNode = sourceImage ? createEditorialSplitNode(editor.state.schema, sourceImage, side) : null;
  if (!node || !splitNode) return false;

  const tr = editor.state.tr.replaceWith(pos, pos + node.nodeSize, splitNode);
  const focusPos = Math.min(pos + 2, tr.doc.content.size);
  editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(focusPos))).scrollIntoView());
  editor.view.focus();
  return true;
}

function buildUnwrappedSplitNodes(
  node: ProseMirrorNode,
  imageType: ProseMirrorNode["type"],
): ProseMirrorNode[] {
  const replacement: ProseMirrorNode[] = [];
  const { src = null, assetPath = null, alt = null } = node.attrs;
  if (src || assetPath) replacement.push(imageType.create({ src, assetPath, alt: alt || null }));
  node.forEach((child) => {
    if (!isEmptyParagraph(child)) replacement.push(child);
  });
  return replacement;
}

/** Unwraps an editorial split back into a standalone image followed by its rich-text blocks. */
export function unwrapEditorialSplit(editor: Editor, getPos: () => number | undefined): boolean {
  const pos = getPos();
  if (pos === undefined || editor.isDestroyed) return false;
  const node = editor.state.doc.nodeAt(pos);
  const imageType = editor.state.schema.nodes.image;
  if (!node || node.type.name !== "editorialSplit" || !imageType) return false;

  const replacement = buildUnwrappedSplitNodes(node, imageType);
  if (!replacement.length) return false;
  editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, replacement));
  return true;
}

/** Appends imported images directly inside an existing `imageGroup`, preserving any explicit layout. */
export function appendImagesIntoGroup(
  editor: Editor,
  getPos: () => number | undefined,
  images: readonly ImageContent[],
): boolean {
  const pos = getPos();
  if (pos === undefined || editor.isDestroyed || !images.length) return false;
  const node = editor.state.doc.nodeAt(pos);
  const imageType = editor.state.schema.nodes.image;
  if (!node || node.type.name !== "imageGroup" || !imageType) return false;
  const children = extractImagesFromBlock(node);
  const added = images.map((image) => imageType.create(image.attrs));
  const nextGroup = node.type.create(node.attrs, [...children, ...added]);
  editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, nextGroup));
  return true;
}

/** Combines a standalone image with newly imported images into a side-by-side gallery group. */
export function appendImagesBesideSingleImage(
  editor: Editor,
  getPos: () => number | undefined,
  images: readonly ImageContent[],
): boolean {
  const pos = getPos();
  if (pos === undefined || editor.isDestroyed || !images.length) return false;
  const node = editor.state.doc.nodeAt(pos);
  const imageType = editor.state.schema.nodes.image;
  const groupType = editor.state.schema.nodes.imageGroup;
  if (!node || node.type.name !== "image" || !imageType || !groupType) return false;
  const added = images.map((image) => imageType.create(image.attrs));
  const nextGroup = groupType.create({ layout: "auto" }, [node, ...added]);
  editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, nextGroup));
  return true;
}
