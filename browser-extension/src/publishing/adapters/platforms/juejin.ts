import type { FieldDiagnostic, PlatformAdapter } from "../../engine/adapter-contract";
import { qAny } from "../../engine/dom-expr";
import { fillControlledField } from "../../engine/editor-strategies";
import { fillMarkdownWithCdnImages } from "../../engine/markdown-image-upload";

const TITLE = qAny(["input.title-input", 'input[placeholder*="输入文章标题"]']);
const EDITOR = qAny([
  ".bytemd-editor .cm-content",
  ".bytemd-editor .CodeMirror",
  ".CodeMirror",
  ".bytemd-editor textarea",
]);

export const juejinAdapter: PlatformAdapter = {
  id: "juejin",
  displayName: "Juejin",
  composeUrl: () => "https://juejin.cn/editor/drafts/new?v=2",
  loginCheck: {
    urlPatterns: [/\/login/iu],
    domExpr: `!!document.querySelector('.auth-modal-box, .login-dialog')`,
  },
  readyExpr: () => `!!(${TITLE}) && !!(${EDITOR})`,
  async fillFields(ctx) {
    const { payload } = ctx.job;
    const results: FieldDiagnostic[] = [
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE,
        value: payload.title,
        maxLength: 100,
      }),
    ];
    results.push(
      ...(await fillMarkdownWithCdnImages(ctx, {
        editorExpr: EDITOR,
        markdown: payload.bodyMarkdown,
        platformLabel: "Juejin",
      })),
    );
    return results;
  },
  publishButtonExpr: qAny([
    "button.xitu-btn:not(.btn-drafts)",
    "button.publish-btn",
    ".publish-popup button",
  ]),
};
