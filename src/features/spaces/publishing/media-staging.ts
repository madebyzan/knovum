import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { stagePublishMediaFile } from "./publish-ipc";

export type MediaPickKind = "all" | "image" | "video";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif"];
const VIDEO_EXTENSIONS = ["mp4", "mov", "webm", "m4v"];
const ALL_MEDIA_EXTENSIONS = [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS];

export interface LocalMediaStageResult {
  staged: StagedPublishAsset[];
  errors: string[];
}

export async function stageSelectedLocalMedia(kind: MediaPickKind = "all"): Promise<LocalMediaStageResult> {
  const extensions =
    kind === "image" ? IMAGE_EXTENSIONS : kind === "video" ? VIDEO_EXTENSIONS : ALL_MEDIA_EXTENSIONS;
  const selected = await openDesktopFileDialog({
    multiple: kind !== "video",
    filters: [{ name: "Media", extensions }],
  });
  const paths = Array.isArray(selected) ? selected : typeof selected === "string" ? [selected] : [];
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
