import type { FieldDiagnostic, PlatformAdapter } from "../../composer/adapter-contract";
import { byText, qAny } from "../../composer/dom-expr";
import { fillControlledField } from "../../composer/editor-strategies";
import { fillRichBodyWithCdnImages, uploadCoverAsset } from "../../composer/image-cdn-upload";
import { pickDropdownOptionTags } from "../../composer/topic-autocomplete";

const TITLE = qAny([".WriteIndex-titleInput textarea", 'textarea[placeholder*="请输入标题"]']);
const BODY = qAny([
  ".public-DraftEditor-content[contenteditable='true']",
  ".ProseMirror[contenteditable='true']",
  "[contenteditable='true']",
]);
const COVER_INPUT = qAny([".WriteCoverV2-uploadInput", 'input[type="file"][accept*="image"]']);
const TOPIC_ADD_TRIGGER = `(${qAny([".PublishPanel-TopicAddButton", ".TopicTag-addButton"])} || ${byText("添加话题")})`;
const TOPIC_INPUT = qAny([
  ".PublishPanel-TopicInput input",
  'input[placeholder*="搜索话题"]',
  'input[placeholder*="添加话题"]',
]);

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
      ...(await fillRichBodyWithCdnImages(ctx, {
        platform: "zhihu",
        platformLabel: "Zhihu",
        bodyExpr: BODY,
      })),
    );
    const coverDiag = await uploadCoverAsset(ctx, COVER_INPUT, "Zhihu");
    if (coverDiag) results.push(coverDiag);
    const topicDiag = await pickDropdownOptionTags(ctx, {
      rawTags: payload.tags,
      maxTags: 5,
      triggerExpr: TOPIC_ADD_TRIGGER,
      inputExpr: TOPIC_INPUT,
      optionSelector: '.PublishPanel-TopicSuggestion, .Menu-item, [role="option"]',
      waitInputTimeoutMs: 3_500,
      triggerDelayMs: 250,
      emptyMessage: "No matching Zhihu topic found",
    });
    if (topicDiag) results.push(topicDiag);
    return results;
  },
  publishButtonExpr: qAny([".PublishPanel-triggerButton", "button.Button--primary"]),
};
