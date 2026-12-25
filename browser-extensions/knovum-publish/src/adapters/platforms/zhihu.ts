import type { PlatformDomAdapter } from "../adapter-contract";
import { pasteRichContent } from "../dom-editors";
import { fillRichHtmlWithInlineImages, resolveInlineHtmlImages } from "../dom-image-upload";
import { attachOptionalImages } from "../dom-media";
import {
  buildAdapterOutcome,
  fillControlledTitleField,
  highlightPublishButton,
  recordFillResult,
  waitForAnySelector,
} from "../dom-primitives";

export const zhihuAdapter: PlatformDomAdapter = {
  platformId: "zhihu",
  displayName: "Zhihu",
  loginUrlHints: ["/signin"],
  loginSelectors: [".SignFlow", ".Login-content"],
  publishButtonSelectors: [".PublishPanel-triggerButton", "button.Button--primary"],
  async fill(doc, payload, assets, report) {
    const filled: string[] = [];
    const missing: string[] = [];
    await report("filling_content", "Filling Zhihu article title and rich content…");

    await fillControlledTitleField({
      doc,
      selectors: [".WriteIndex-titleInput textarea", "textarea[placeholder*='请输入标题']"],
      title: payload.title,
      filled,
      missing,
    });

    const bodyEl = await waitForAnySelector<HTMLElement>(
      doc,
      [
        ".public-DraftEditor-content[contenteditable='true']",
        ".ProseMirror[contenteditable='true']",
        "[contenteditable='true']",
      ],
      15_000,
    );
    const bodyOk = bodyEl
      ? await (async () => {
          const resolved = await resolveInlineHtmlImages({
            platformId: "zhihu",
            doc,
            bodyHtml: payload.bodyHtml,
            assets,
            report,
          });
          return fillRichHtmlWithInlineImages({
            doc,
            el: bodyEl,
            bodyHtml: resolved.html,
            plainText: payload.plainText,
            assets,
            unresolvedCount: resolved.unresolvedCount,
            pasteFull: pasteRichContent,
          });
        })()
      : false;
    recordFillResult(bodyOk, "body", filled, missing);

    const images = assets.filter((a) => a.mimeType.startsWith("image/"));
    await attachOptionalImages({
      doc,
      selectors: [".WriteCoverV2-uploadInput", "input[type='file'][accept*='image']"],
      assets: images,
      maxCount: 1,
      fieldName: "cover",
      filled,
      onUploading: async () => {
        await report("uploading_assets", "Attaching cover image to Zhihu…");
      },
    });

    highlightPublishButton(doc, this.publishButtonSelectors);
    return buildAdapterOutcome(filled, missing, this.displayName);
  },
};
