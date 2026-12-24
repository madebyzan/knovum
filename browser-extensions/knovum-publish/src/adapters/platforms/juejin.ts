import type { PlatformDomAdapter } from "../adapter-contract";
import { fillMarkdownBodyField } from "../dom-editors";
import { pasteImageFilesIntoEditor } from "../dom-media";
import { buildAdapterOutcome, fillControlledTitleField, highlightPublishButton } from "../dom-primitives";

export const juejinAdapter: PlatformDomAdapter = {
  platformId: "juejin",
  displayName: "Juejin",
  loginUrlHints: ["/login"],
  loginSelectors: [".auth-modal-box", ".login-dialog"],
  publishButtonSelectors: ["button.xitu-btn:not(.btn-drafts)", "button.publish-btn", ".publish-popup button"],
  async fill(doc, payload, assets, report) {
    const filled: string[] = [];
    const missing: string[] = [];
    await report("filling_content", "Filling Juejin title and Markdown…");

    await fillControlledTitleField({
      doc,
      selectors: ["input.title-input", "input[placeholder*='输入文章标题']"],
      title: payload.title,
      filled,
      missing,
    });
    const editorEl = await fillMarkdownBodyField({
      doc,
      selectors: [
        ".bytemd-editor .CodeMirror textarea",
        ".CodeMirror textarea",
        ".bytemd-editor .cm-content",
        ".CodeMirror",
        ".bytemd-editor textarea",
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
