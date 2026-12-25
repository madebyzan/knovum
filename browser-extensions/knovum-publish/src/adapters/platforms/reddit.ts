import type { PlatformDomAdapter } from "../adapter-contract";
import { execRichContent } from "../dom-editors";
import { attachOptionalMedia } from "../dom-media";
import {
  buildAdapterOutcome,
  fillControlledTitleField,
  highlightPublishButton,
  recordFillResult,
  unwrapSectionContainer,
  waitForAnySelector,
} from "../dom-primitives";

export const redditAdapter: PlatformDomAdapter = {
  platformId: "reddit",
  displayName: "Reddit",
  loginUrlHints: ["/login", "/register"],
  loginSelectors: ["shreddit-login", "input[name='username']"],
  publishButtonSelectors: [
    "r-post-form-submit-button button",
    "button#submit-post-button",
    "button[slot='submit-button']",
  ],
  async fill(doc, payload, assets, report) {
    const filled: string[] = [];
    const missing: string[] = [];
    await report("filling_content", "Filling Reddit title and post body…");

    await fillControlledTitleField({
      doc,
      selectors: [
        "post-composer-title textarea[name='title']",
        "faceplate-textarea-input[name='title'] textarea",
        "textarea[name='title']",
        "input[name='title']",
      ],
      title: payload.title,
      maxLength: 300,
      filled,
      missing,
      shadow: true,
    });

    const bodyEl = await waitForAnySelector<HTMLElement>(
      doc,
      [
        "div[name='body'][role='textbox'][contenteditable='true']",
        "shreddit-composer [contenteditable='true']",
        "div[role='textbox'][contenteditable='true']",
        "textarea[name='body']",
        "[contenteditable='true']",
      ],
      10_000,
      { shadow: true },
    );
    const cleanHtml = unwrapSectionContainer(payload.bodyHtml);
    const bodyOk = bodyEl
      ? await execRichContent(doc, bodyEl, cleanHtml, payload.plainText || payload.bodyMarkdown)
      : false;
    recordFillResult(bodyOk, "body", filled, missing);

    await attachOptionalMedia({
      doc,
      assets,
      videoSelectors: ["input[type='file'][accept*='video']", "input[type='file']"],
      imageSelectors: ["input[type='file'][accept*='image']", "input[type='file']"],
      triggerSelectors: ["post-composer-toolbar-button-video", "post-composer-toolbar-button-image"],
      maxImages: 4,
      filled,
      onUploading: async (isVideo) => {
        await report(
          "uploading_assets",
          isVideo ? "Attaching video to Reddit post…" : "Attaching media to Reddit post…",
        );
      },
    });

    highlightPublishButton(doc, this.publishButtonSelectors, { shadow: true });
    return buildAdapterOutcome(filled, missing, this.displayName);
  },
};
