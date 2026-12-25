import type { PlatformDomAdapter } from "../adapter-contract";
import { fillMarkdownBodyField } from "../dom-editors";
import { pasteImageFilesIntoEditor } from "../dom-media";
import {
  buildAdapterOutcome,
  fillControlledTitleField,
  highlightPublishButton,
  queryFirst,
  sleep,
} from "../dom-primitives";

export const csdnAdapter: PlatformDomAdapter = {
  platformId: "csdn",
  displayName: "CSDN",
  loginUrlHints: ["passport.csdn.net"],
  loginSelectors: [".login-box", ".main-login"],
  publishButtonSelectors: ["button.btn-publish", ".article-bar__user-box button"],
  async fill(doc, payload, assets, report) {
    const filled: string[] = [];
    const missing: string[] = [];
    await report("filling_content", "Filling CSDN title and Markdown…");

    // CSDN keeps `.article-bar__title--input` hidden at 0x0 behind `.article-bar__title-display` until clicked.
    const titleDisplay = queryFirst<HTMLElement>(doc, [
      ".article-bar__title-display",
      ".article-bar__input-box",
    ]);
    if (titleDisplay) {
      titleDisplay.click();
      await sleep(120);
    }

    await fillControlledTitleField({
      doc,
      selectors: [
        ".article-bar__title--input",
        ".article-bar__title input",
        "input[placeholder*='文章标题']",
      ],
      title: payload.title,
      filled,
      missing,
    });
    const editorEl = await fillMarkdownBodyField({
      doc,
      selectors: [
        "pre.editor__inner[contenteditable='true']",
        ".editor__inner[contenteditable='true']",
        ".CodeMirror textarea",
        "pre.editor__inner",
        "[contenteditable='true']",
      ],
      markdown: payload.bodyMarkdown,
      filled,
      missing,
    });

    if (editorEl && pasteImageFilesIntoEditor(editorEl, assets, 6)) {
      filled.push("images");
    }

    highlightPublishButton(doc, this.publishButtonSelectors);
    return buildAdapterOutcome(filled, missing, this.displayName);
  },
};
