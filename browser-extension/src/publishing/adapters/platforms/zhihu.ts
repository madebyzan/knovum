import type { FieldDiagnostic, PlatformAdapter } from "../../engine/adapter-contract";
import { qAny } from "../../engine/dom-expr";
import { fillControlledField } from "../../engine/editor-strategies";
import { fillRichBodyAndCover } from "../../engine/image-cdn-upload";

const TITLE = qAny([".WriteIndex-titleInput textarea", 'textarea[placeholder*="请输入标题"]']);
const BODY = qAny([
  ".public-DraftEditor-content[contenteditable='true']",
  ".ProseMirror[contenteditable='true']",
  "[contenteditable='true']",
]);
const COVER_INPUT = qAny([".WriteCoverV2-uploadInput", 'input[type="file"][accept*="image"]']);

export const zhihuAdapter: PlatformAdapter = {
  id: "zhihu",
  displayName: "Zhihu",
  composeUrl: () => "https://zhuanlan.zhihu.com/write",
  loginCheck: {
    urlPatterns: [/\/signin/iu],
    domExpr: `!!document.querySelector('.SignFlow, .Login-content')`,
  },
  readyExpr: () => `!!(${TITLE}) && !!(${BODY})`,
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
      ...(await fillRichBodyAndCover(ctx, {
        platform: "zhihu",
        platformLabel: "Zhihu",
        bodyExpr: BODY,
        coverInputExpr: COVER_INPUT,
      })),
    );
    return results;
  },
  publishButtonExpr: qAny([".PublishPanel-triggerButton", "button.Button--primary"]),
};
