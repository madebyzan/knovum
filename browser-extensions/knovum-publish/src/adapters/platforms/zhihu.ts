import { type FieldDiagnostic, fieldOk, type PlatformAdapterV2 } from "../../engine/adapter-contract";
import { qAny } from "../../engine/dom-expr";
import { fillControlledField, fillRichHtml } from "../../engine/editor-strategies";
import { resolveInlineImagesToCdn } from "../../engine/image-cdn-upload";

const TITLE = qAny([".WriteIndex-titleInput textarea", 'textarea[placeholder*="请输入标题"]']);
const BODY = qAny([
  ".public-DraftEditor-content[contenteditable='true']",
  ".ProseMirror[contenteditable='true']",
  "[contenteditable='true']",
]);

export const zhihuAdapter: PlatformAdapterV2 = {
  id: "zhihu",
  displayName: "Zhihu",
  composeUrl: () => "https://zhuanlan.zhihu.com/write",
  loginCheck: {
    urlPatterns: [/\/signin/iu],
    domExpr: `!!document.querySelector('.SignFlow, .Login-content')`,
  },
  readyExpr: () => `!!(${TITLE}) && !!(${BODY})`,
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

    const cdn = await resolveInlineImagesToCdn(ctx, "zhihu", payload.bodyHtml);
    results.push(
      await fillRichHtml(ctx, {
        field: "body",
        elemExpr: BODY,
        html: cdn.html,
        plainText: payload.plainText,
      }),
    );

    const cover = ctx.job.assets.find((a) => a.mimeType.startsWith("image/") && a.localPath);
    if (cover) {
      const coverInput = qAny([".WriteCoverV2-uploadInput", 'input[type="file"][accept*="image"]']);
      if (await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${coverInput})`)) {
        await ctx.driver.setFiles(ctx.tabId, coverInput, [cover.localPath]);
        results.push(fieldOk("cover", cover.fileName));
      }
    }
    return results;
  },
  publishButtonExpr: qAny([".PublishPanel-triggerButton", "button.Button--primary"]),
};
