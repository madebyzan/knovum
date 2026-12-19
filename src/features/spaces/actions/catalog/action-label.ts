import { camelCase } from "es-toolkit";

import { i18n } from "../../../../foundation/i18n/instance";

/**
 * Actions that carry a human label. The Agent-only queries and mutations of the catalog
 * (`read-node`, `search-nodes`, `create-section`, …) are deliberately absent: they name
 * themselves in diagnostic surfaces and never appear in a creation menu.
 */
const LABELED_ACTIONS = new Set([
  "add-video-subtitles",
  "extract-image-selection",
  "generate-document",
  "generate-image",
  "generate-image-angle",
  "generate-image-depth",
  "generate-video",
  "remove-image-background",
  "remove-image-object",
  "split-image-layers",
  "slice-sticker-sheet",
  "translate-document",
  "upscale-image",
]);

/**
 * The single label source for Space Actions. Creation menus, Agent activity and any other surface
 * that names an Action read from here, so one translation renames it everywhere.
 */
export function spaceActionLabel(actionId: string): string {
  if (!LABELED_ACTIONS.has(actionId)) return actionId;
  return i18n.global.t(`spaces.creation.actions.${camelCase(actionId)}`);
}
