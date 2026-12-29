import { runSequential, sleep } from "../../drivers/driver-contract";
import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMissing,
  fieldOk,
  normalizeUniqueTags,
  type PlatformAdapter,
} from "../../engine/adapter-contract";
import { byText, qAny } from "../../engine/dom-expr";
import { fillControlledField } from "../../engine/editor-strategies";
import { fillRichBodyAndCover } from "../../engine/image-cdn-upload";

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

async function pickSingleZhihuTopic(ctx: AdapterRunContext, tag: string): Promise<boolean> {
  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${TOPIC_INPUT})`))) {
    await ctx.driver.click(ctx.tabId, TOPIC_ADD_TRIGGER);
    await sleep(250);
  }
  const hasInput = await ctx.driver.waitFor(ctx.tabId, `!!(${TOPIC_INPUT})`, { timeoutMs: 3_500 });
  if (!hasInput) return false;
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const el = ${TOPIC_INPUT}; if (!el) return false; el.focus(); el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
  );
  await ctx.driver.insertText(ctx.tabId, tag);
  await sleep(450);

  const picked = await ctx.driver.evaluate<boolean>(
    ctx.tabId,
    `(() => {
      const want = ${JSON.stringify(tag.toLowerCase())};
      const opts = [...document.querySelectorAll('.PublishPanel-TopicSuggestion, .Menu-item, [role="option"]')]
        .filter((el) => el.getClientRects().length > 0);
      if (opts.length === 0) return false;
      const exact = opts.find((el) => (el.textContent || "").trim().toLowerCase() === want);
      const partial = opts.find((el) => (el.textContent || "").trim().toLowerCase().includes(want));
      const chosen = exact || partial;
      if (!chosen) return false;
      chosen.click();
      return true;
    })()`,
  );
  await sleep(250);
  return Boolean(picked);
}

async function fillZhihuTopics(
  ctx: AdapterRunContext,
  rawTags: readonly string[],
): Promise<FieldDiagnostic | null> {
  const tags = normalizeUniqueTags(rawTags, 5);
  if (tags.length === 0) return null;

  let picked = 0;
  await runSequential(tags, async (tag) => {
    if (await pickSingleZhihuTopic(ctx, tag)) picked += 1;
  });
  return picked > 0
    ? fieldOk("tags", `${picked}/${tags.length}`)
    : fieldMissing("tags", "No matching Zhihu topic found");
}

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
    const topicDiag = await fillZhihuTopics(ctx, payload.tags);
    if (topicDiag) results.push(topicDiag);
    return results;
  },
  publishButtonExpr: qAny([".PublishPanel-triggerButton", "button.Button--primary"]),
};
