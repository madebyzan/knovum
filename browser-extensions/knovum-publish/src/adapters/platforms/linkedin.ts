import type { PlatformDomAdapter } from "../adapter-contract";
import { execRichContent } from "../dom-editors";
import { attachOptionalMedia } from "../dom-media";
import {
  buildAdapterOutcome,
  highlightButtonBySelectorOrText,
  queryFirst,
  recordFillResult,
  sleep,
  waitForAnySelector,
} from "../dom-primitives";

export const linkedinAdapter: PlatformDomAdapter = {
  platformId: "linkedin",
  displayName: "LinkedIn",
  loginUrlHints: ["/login", "/uas/login"],
  loginSelectors: ["form.login__form", "#username"],
  publishButtonSelectors: ["button.share-actions__primary-action", "button[aria-label='Post']"],
  async fill(doc, payload, assets, report) {
    const filled: string[] = [];
    const missing: string[] = [];
    await report("filling_content", "Filling LinkedIn share composer…");

    const startBtn = queryFirst<HTMLButtonElement>(doc, [
      "button.share-box-feed-entry__trigger",
      "button[aria-label*='Start a post']",
    ]);
    if (
      startBtn &&
      !queryFirst(doc, [".tiptap.ProseMirror[contenteditable='true']", ".ql-editor[contenteditable='true']"])
    ) {
      startBtn.click();
      await sleep(700);
    }

    const editor = await waitForAnySelector<HTMLElement>(
      doc,
      [
        ".tiptap.ProseMirror[contenteditable='true']",
        ".share-creation-state__text-editor .ql-editor",
        ".ql-editor[contenteditable='true']",
        "[role='textbox'][contenteditable='true']",
      ],
      16_000,
    );
    const tagsLine = payload.tags.length > 0 ? `\n\n${payload.tags.map((t) => `#${t}`).join(" ")}` : "";
    const text = `${payload.plainText.trim()}${tagsLine}`.trim();
    const ok = editor ? await execRichContent(doc, editor, "", text) : false;
    recordFillResult(ok, "body", filled, missing);

    await attachOptionalMedia({
      doc,
      assets,
      videoSelectors: ["input[type='file'][accept*='video']", "input[type='file']"],
      imageSelectors: ["input[type='file'][accept*='image']", "input[type='file']"],
      triggerSelectors: [
        "button[aria-label*='媒体']",
        "button[aria-label*='Add media']",
        "button[aria-label*='Add a video']",
        "button[aria-label*='Media']",
      ],
      maxImages: 9,
      filled,
      onUploading: async (isVideo) => {
        await report(
          "uploading_assets",
          isVideo ? "Attaching video to LinkedIn post…" : "Attaching images to LinkedIn post…",
        );
      },
    });

    highlightButtonBySelectorOrText(doc, this.publishButtonSelectors, ["Post", "动态", "发布"]);
    return buildAdapterOutcome(filled, missing, this.displayName);
  },
};
