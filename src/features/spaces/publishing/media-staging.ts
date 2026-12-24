import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { renderCardSlideToPng } from "./cards/card-renderer";
import { buildInitialCardSlides } from "./cards/card-templates";
import type { PlatformDraftState } from "./draft-state";
import { stagePublishAsset, stagePublishMediaFile } from "./publish-ipc";

const MEDIA_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif", "mp4", "mov", "webm", "m4v"];

export async function pickAndStageLocalMedia(): Promise<StagedPublishAsset[]> {
  const selected = await openDesktopFileDialog({
    multiple: true,
    filters: [{ name: "Media", extensions: MEDIA_EXTENSIONS }],
  });
  const paths = Array.isArray(selected) ? selected : typeof selected === "string" ? [selected] : [];
  if (paths.length === 0) return [];
  return Promise.all(paths.map((filePath) => stagePublishMediaFile({ filePath })));
}

export function ensureDraftCardSlides(draft: PlatformDraftState): void {
  if (draft.cardSlides.length > 0) return;
  draft.cardSlides = buildInitialCardSlides(
    draft.title || "Knovum",
    draft.bodyMarkdown || draft.title,
    draft.title || "Knovum",
  );
}

export async function renderAndStageDraftCards(draft: PlatformDraftState): Promise<StagedPublishAsset[]> {
  if (draft.cardSlides.length === 0) return [];
  const renderedCards = draft.cardSlides
    .map((slide, index) =>
      renderCardSlideToPng({
        slide,
        index,
        total: draft.cardSlides.length,
        templateId: draft.cardTemplateId,
        aspect: draft.cardAspect,
      }),
    )
    .filter((item): item is NonNullable<typeof item> => item !== null);
  const staged = await Promise.all(
    renderedCards.map((rendered) =>
      stagePublishAsset({
        fileName: rendered.fileName,
        mimeType: "image/png",
        base64Data: rendered.base64,
        width: rendered.width,
        height: rendered.height,
        kind: "rendered_card",
      }),
    ),
  );
  draft.stagedCardAssets = staged;
  if (staged[0] && !draft.coverAssetId) draft.coverAssetId = staged[0].assetId;
  return staged;
}
