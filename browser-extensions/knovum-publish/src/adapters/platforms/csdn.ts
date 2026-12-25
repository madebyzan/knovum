import { sleep } from "../../drivers/driver-contract";
import {
  type FieldDiagnostic,
  fieldMismatch,
  fieldOk,
  type PlatformAdapterV2,
} from "../../engine/adapter-contract";
import { qAny } from "../../engine/dom-expr";
import { fillCodeMirrorMarkdown, fillControlledField } from "../../engine/editor-strategies";
import { resolveMarkdownImagesToCdn } from "../../engine/markdown-image-upload";

const TITLE_DISPLAY = qAny([".article-bar__title-display", ".article-bar__input-box"]);
const TITLE_INPUT = qAny([
  ".article-bar__title--input",
  ".article-bar__title input",
  'input[placeholder*="文章标题"]',
]);
const EDITOR = qAny([
  "pre.editor__inner[contenteditable='true']",
  ".editor__inner[contenteditable='true']",
  ".CodeMirror",
  "pre.editor__inner",
]);

export const csdnAdapter: PlatformAdapterV2 = {
  id: "csdn",
  displayName: "CSDN",
  composeUrl: () => "https://editor.csdn.net/md/",
  loginCheck: {
    urlPatterns: [/passport\.csdn\.net/iu],
    domExpr: `!!document.querySelector('.login-box, .main-login')`,
  },
  readyExpr: () => `!!(${EDITOR})`,
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;

    // CSDN keeps the title input at 0x0 behind `.article-bar__title-display` until clicked.
    if (await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${TITLE_DISPLAY})`)) {
      await ctx.driver.click(ctx.tabId, TITLE_DISPLAY);
      await sleep(180);
    }
    results.push(
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE_INPUT,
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
              "Some local images could not be uploaded to CSDN CDN",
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
  publishButtonExpr: qAny(["button.btn-publish", ".article-bar__user-box button"]),
};
