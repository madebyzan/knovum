import { writeDesktopClipboardHtml, writeDesktopClipboardText } from "../../../foundation/desktop/clipboard";
import { openDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { openExternalUrl } from "../../../foundation/desktop/opener";
import type { PublishDispatchPayload } from "../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "./destinations/catalog";
import { resolvePlatformPostText } from "./destinations/destination-spec";
import type { PlatformDraftState } from "./draft-state";
import { exportPublishBundle, hostPublishClipboardPayload } from "./publish-ipc";

async function resolveHostedClipboardContent(
  payload: PublishDispatchPayload,
  approvedAssets?: StagedPublishAsset[],
): Promise<{ bodyHtml: string; bodyMarkdown: string }> {
  if (!approvedAssets || approvedAssets.length === 0) {
    return { bodyHtml: payload.bodyHtml, bodyMarkdown: payload.bodyMarkdown };
  }
  const hasLocalRef =
    payload.bodyHtml.includes("asset://") ||
    payload.bodyHtml.includes("asset.localhost/") ||
    payload.bodyMarkdown.includes("asset://") ||
    payload.bodyMarkdown.includes("asset.localhost/");
  if (!hasLocalRef) {
    return { bodyHtml: payload.bodyHtml, bodyMarkdown: payload.bodyMarkdown };
  }
  try {
    const hosted = await hostPublishClipboardPayload({
      bodyHtml: payload.bodyHtml,
      bodyMarkdown: payload.bodyMarkdown,
      approvedAssets,
    });
    return { bodyHtml: hosted.bodyHtml, bodyMarkdown: hosted.bodyMarkdown };
  } catch {
    return { bodyHtml: payload.bodyHtml, bodyMarkdown: payload.bodyMarkdown };
  }
}

export async function copyFormattedPublishDraft(
  draft: PlatformDraftState,
  payload: PublishDispatchPayload,
  approvedAssets?: StagedPublishAsset[],
): Promise<void> {
  const spec = getPlatformSpec(draft.platformId);
  if (spec.richFormat === "inline_html") {
    const { bodyHtml } = await resolveHostedClipboardContent(payload, approvedAssets);
    return writeDesktopClipboardHtml(bodyHtml, payload.plainText);
  }
  if (spec.richFormat === "markdown") {
    const { bodyMarkdown } = await resolveHostedClipboardContent(payload, approvedAssets);
    const fullMd = payload.title ? `# ${payload.title}\n\n${bodyMarkdown}` : bodyMarkdown;
    return writeDesktopClipboardText(fullMd);
  }
  const text =
    payload.threadItems.length > 0
      ? payload.threadItems
          .map((seg, idx) => resolvePlatformPostText(spec, seg.text, payload.tags, idx))
          .join("\n\n---\n\n")
      : payload.title
        ? `${payload.title}\n\n${payload.plainText}`
        : resolvePlatformPostText(spec, payload.plainText, payload.tags, 0);
  await writeDesktopClipboardText(text);
}

export async function openPublishComposePage(
  draft: PlatformDraftState,
  payload: PublishDispatchPayload,
): Promise<void> {
  const spec = getPlatformSpec(draft.platformId);
  const rawIntentText =
    payload.threadItems.length > 0 && payload.threadItems[0]?.text.trim()
      ? payload.threadItems[0].text
      : payload.plainText;
  const intentText = resolvePlatformPostText(spec, rawIntentText, payload.tags, 0);
  const url = spec.buildWebIntentUrl
    ? spec.buildWebIntentUrl({
        title: payload.title,
        plainText: intentText,
        ...(payload.subreddit ? { subreddit: payload.subreddit } : {}),
        ...(payload.postMode ? { postMode: payload.postMode } : {}),
      })
    : spec.composeUrl;
  await openExternalUrl(url);
}

export async function exportPublishDraftBundle(
  draft: PlatformDraftState,
  payload: PublishDispatchPayload,
  approvedAssets: StagedPublishAsset[],
): Promise<string | null> {
  const selected = await openDesktopFileDialog({ directory: true, multiple: false });
  const dir = typeof selected === "string" ? selected : null;
  if (!dir) return null;
  return exportPublishBundle({ destinationDir: dir, platformId: draft.platformId, payload, approvedAssets });
}
