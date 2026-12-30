import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMissing,
  fieldOk,
  type PlatformAdapter,
} from "../../composer/adapter-contract";
import { deepQAny } from "../../composer/dom-expr";
import { fillControlledField, fillRichHtml } from "../../composer/editor-strategies";
import { selectPublishMedia } from "../../composer/publish-primitives";
import { sleep } from "../../drivers/driver-contract";

const TITLE = deepQAny([
  'post-composer-title textarea[name="title"]',
  'faceplate-textarea-input[name="title"] textarea',
  'textarea[name="title"]',
  'input[name="title"]',
]);
const BODY = deepQAny([
  'div[name="body"][role="textbox"][contenteditable="true"]',
  'shreddit-composer [contenteditable="true"]',
  'div[role="textbox"][contenteditable="true"]',
  'textarea[name="body"]',
]);

async function attachRedditMedia(ctx: AdapterRunContext): Promise<FieldDiagnostic | null> {
  const { video, media: chosen } = selectPublishMedia(ctx.job.assets, { maxImages: 20 });
  if (chosen.length === 0) return null;

  const trigger = deepQAny([
    video ? "post-composer-toolbar-button-video" : "post-composer-toolbar-button-image",
  ]);
  const inputExpr = deepQAny([
    video ? 'input[type="file"][accept*="video"]' : 'input[type="file"][accept*="image"]',
    'input[type="file"]',
  ]);
  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${inputExpr})`))) {
    await ctx.driver.click(ctx.tabId, trigger);
    await sleep(500);
  }
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${inputExpr})`, { timeoutMs: 6_000 }))) {
    return fieldMissing(video ? "video" : "images", "Reddit media upload input not found");
  }
  await ctx.driver.setFiles(
    ctx.tabId,
    inputExpr,
    chosen.map((a) => a.localPath),
  );
  return fieldOk(video ? "video" : "images", `${chosen.length} file(s)`);
}

export const redditAdapter: PlatformAdapter = {
  id: "reddit",
  displayName: "Reddit",
  composeUrl: (job) => {
    const sub = job.payload.subreddit?.trim().replace(/^r\//u, "");
    return sub
      ? `https://www.reddit.com/r/${encodeURIComponent(sub)}/submit`
      : "https://www.reddit.com/submit";
  },
  loginCheck: {
    urlPatterns: [/\/login/iu, /\/register/iu],
    domExpr: `!!(${deepQAny(["shreddit-login", 'input[name="username"]', 'input[name="password"]'])})`,
  },
  readyExpr: () => `!!(${TITLE})`,
  async fillFields(ctx) {
    const { payload } = ctx.job;
    const results: FieldDiagnostic[] = [
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE,
        value: payload.title,
        maxLength: 300,
      }),
    ];
    if (payload.bodyHtml || payload.plainText) {
      results.push(
        await fillRichHtml(ctx, {
          field: "body",
          elemExpr: BODY,
          html: payload.bodyHtml,
          plainText: payload.plainText || payload.bodyMarkdown,
        }),
      );
    }
    const media = await attachRedditMedia(ctx);
    if (media) results.push(media);
    return results;
  },
  publishButtonExpr: deepQAny([
    "r-post-form-submit-button button",
    "button#submit-post-button",
    'button[slot="submit-button"]',
  ]),
};
