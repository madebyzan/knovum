import {
  type FieldDiagnostic,
  fieldMissing,
  fieldOk,
  type PlatformAdapter,
} from "../../composer/adapter-contract";
import { anyText, qAny } from "../../composer/dom-expr";
import { fillProseText, sliceCodePoints } from "../../composer/editor-strategies";
import { appendHashtags, selectPublishMedia } from "../../composer/publish-primitives";
import { sleep } from "../../drivers/driver-contract";

const START_POST = qAny([
  "button.share-box-feed-entry__trigger",
  'button[aria-label*="Start a post"]',
  'button[aria-label*="发布动态"]',
]);
const EDITOR = qAny([
  ".tiptap.ProseMirror[contenteditable='true']",
  ".share-creation-state__text-editor .ql-editor",
  ".ql-editor[contenteditable='true']",
  '[role="dialog"] [role="textbox"][contenteditable="true"]',
]);

export const linkedinAdapter: PlatformAdapter = {
  id: "linkedin",
  displayName: "LinkedIn",
  composeUrl: () => "https://www.linkedin.com/feed/?shareActive=true",
  loginCheck: {
    urlPatterns: [/\/login/iu, /\/uas\/login/iu, /\/checkpoint/iu, /linkedin\.cn\/incareer/iu],
    domExpr: `!!document.querySelector('form.login__form, #username')`,
  },
  readyExpr: () => `!!(${EDITOR}) || !!(${START_POST})`,
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;

    if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${EDITOR})`))) {
      await ctx.driver.click(ctx.tabId, START_POST);
      await ctx.driver.waitFor(ctx.tabId, `!!(${EDITOR})`, { timeoutMs: 12_000 });
    }

    const text = sliceCodePoints(appendHashtags(payload.plainText, payload.tags, 5), 3_000);
    results.push(await fillProseText(ctx, { field: "body", elemExpr: EDITOR, text }));

    const { video, media: chosen } = selectPublishMedia(ctx.job.assets, { maxImages: 9 });
    if (chosen.length > 0) {
      const mediaTrigger = qAny([
        'button[aria-label*="Add media"]',
        'button[aria-label*="Add a video"]',
        'button[aria-label*="媒体"]',
        'button[aria-label*="Media"]',
      ]);
      const inputSel = video
        ? qAny(['input[type="file"][accept*="video"]', 'input[type="file"]'])
        : qAny(['input[type="file"][accept*="image"]', 'input[type="file"]']);
      if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${inputSel})`))) {
        await ctx.driver.click(ctx.tabId, mediaTrigger);
        await sleep(500);
      }
      if (await ctx.driver.waitFor(ctx.tabId, `!!(${inputSel})`, { timeoutMs: 6_000 })) {
        await ctx.driver.setFiles(
          ctx.tabId,
          inputSel,
          chosen.map((a) => a.localPath),
        );
        results.push(fieldOk(video ? "video" : "images", `${chosen.length} file(s)`));
      } else {
        results.push(fieldMissing(video ? "video" : "images", "LinkedIn media upload input not found"));
      }
    }
    return results;
  },
  publishButtonExpr: `document.querySelector('button.share-actions__primary-action, button[aria-label="Post"]') || ${anyText(["Post", "发布", "动态"])}`,
};
