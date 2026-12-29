import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { stagePublishMediaFile } from "./publish-ipc";

export type MediaPickKind = "all" | "image" | "video" | "cover";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif"];
const VIDEO_EXTENSIONS = ["mp4", "mov", "webm", "m4v"];
const EXTENSIONS_BY_KIND: Record<MediaPickKind, string[]> = {
  image: IMAGE_EXTENSIONS,
  cover: IMAGE_EXTENSIONS,
  video: VIDEO_EXTENSIONS,
  all: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS],
};

export interface LocalMediaStageResult {
  staged: StagedPublishAsset[];
  errors: string[];
}

function normalizeSelectedPaths(selected: string | string[] | null): string[] {
  if (Array.isArray(selected)) return selected;
  return typeof selected === "string" ? [selected] : [];
}

export async function stageSelectedLocalMedia(kind: MediaPickKind = "all"): Promise<LocalMediaStageResult> {
  const selected = await openDesktopFileDialog({
    multiple: kind !== "video" && kind !== "cover",
    filters: [{ name: "Media", extensions: EXTENSIONS_BY_KIND[kind] }],
  });
  const paths = normalizeSelectedPaths(selected);
  if (paths.length === 0) return { staged: [], errors: [] };
  const outcomes = await Promise.allSettled(paths.map((filePath) => stagePublishMediaFile({ filePath })));
  const staged: StagedPublishAsset[] = [];
  const errors: string[] = [];
  for (const outcome of outcomes) {
    if (outcome.status === "fulfilled") staged.push(outcome.value);
    else errors.push(getErrorMessage(outcome.reason));
  }
  return { staged, errors };
}
