import {
  type FieldDiagnostic,
  fieldMismatch,
  fieldOk,
  type PlatformAdapterV2,
} from "../../engine/adapter-contract";
import { qAny } from "../../engine/dom-expr";
import { fillCodeMirrorMarkdown, fillControlledField } from "../../engine/editor-strategies";
import { resolveMarkdownImagesToCdn } from "../../engine/markdown-image-upload";

const TITLE = qAny(["input.title-input", 'input[placeholder*="输入文章标题"]']);
const EDITOR = qAny([
  ".bytemd-editor .cm-content",
  ".bytemd-editor .CodeMirror",
  ".CodeMirror",
  ".bytemd-editor textarea",
]);

export const juejinAdapter: PlatformAdapterV2 = {
  id: "juejin",
  displayName: "Juejin",
  composeUrl: () => "https://juejin.cn/editor/drafts/new?v=2",
  loginCheck: {
    urlPatterns: [/\/login/iu],
    domExpr: `!!document.querySelector('.auth-modal-box, .login-dialog')`,
  },
  readyExpr: () => `!!(${TITLE}) && !!(${EDITOR})`,
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;
    results.push(
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE,
        value: payload.title,
        maxLength: 100,
      }),
    );

    const cdn = await resolveMarkdownImagesToCdn(ctx, EDITOR, payload.bodyMarkdown);
    if (cdn.uploaded > 0 || cdn.unresolved > 0) {
      results.push(
        cdn.unresolved === 0
          ? fieldOk("images", `${cdn.uploaded} CDN image(s)`)
          : fieldMismatch(
              "images",
              `${cdn.uploaded + cdn.unresolved} CDN images`,
              `${cdn.uploaded} uploaded`,
              "Some local images could not be uploaded to Juejin CDN",
            ),
      );
    }

    results.push(
      await fillCodeMirrorMarkdown(ctx, {
        field: "body",
        elemExpr: EDITOR,
        markdown: cdn.markdown,
      }),
    );
    return results;
  },
  publishButtonExpr: qAny([
    "button.xitu-btn:not(.btn-drafts)",
    "button.publish-btn",
    ".publish-popup button",
  ]),
};
