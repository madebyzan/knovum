import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMissing,
  fieldOk,
  type PlatformAdapter,
} from "../../composer/adapter-contract";
import { byText, q } from "../../composer/dom-expr";
import { fillControlledField, fillProseText, sliceCodePoints } from "../../composer/editor-strategies";
import { splitOrientationCovers } from "../../composer/publish-primitives";
import { fillDatetimeScheduleInput, toBeijingTime } from "../../composer/schedule-time";
import { pickTopicsAutocomplete } from "../../composer/topic-autocomplete";
import { sleep } from "../../drivers/driver-contract";

const TITLE = q('input[placeholder="填写作品标题，为作品获得更多流量"]');
const EDITOR = q(".editor-kit-container[contenteditable=true]");
const COVER_INPUT = `[...document.querySelectorAll('input.semi-upload-hidden-input')].find((i) => {
  let p = i;
  for (let k = 0; k < 4 && p; k += 1) p = p.parentElement;
  return Boolean(p && p.innerText && p.innerText.includes('上传封面'));
}) || null`;

async function applySchedule(ctx: AdapterRunContext, epochMs: number): Promise<FieldDiagnostic> {
  const s = toBeijingTime(epochMs);
  const input = `document.querySelector('[class*=schedule-part] input.semi-input')`;
  const clicked = await ctx.driver.evaluate<boolean>(
    ctx.tabId,
    `(() => {
      const l = [...document.querySelectorAll('[class*=schedule-part] label')].find((x) => x.textContent.includes('定时发布'));
      if (!l) return false;
      l.click();
      return true;
    })()`,
  );
  if (!clicked || !(await ctx.driver.waitFor(ctx.tabId, `!!(${input})`, { timeoutMs: 5_000 }))) {
    return fieldMissing("schedule", "Douyin schedule option not found");
  }
  return fillDatetimeScheduleInput(ctx, {
    inputExpr: input,
    targetText: s.text,
    pressEscape: true,
    afterInsertDelayMs: 450,
    afterEnterDelayMs: 350,
    afterBlurDelayMs: 350,
  });
}

async function uploadCoverAssets(
  ctx: AdapterRunContext,
  horizPath: string | null,
  vertPath: string | null,
): Promise<FieldDiagnostic> {
  await sleep(1_200);
  if (horizPath) {
    await ctx.driver.setFiles(ctx.tabId, COVER_INPUT, [horizPath]);
    await sleep(2_500);
  }
  if (vertPath) {
    await ctx.driver.click(ctx.tabId, byText("设置竖封面", "document.body", true));
    await sleep(1_800);
    await ctx.driver.setFiles(ctx.tabId, COVER_INPUT, [vertPath]);
    await sleep(2_500);
  }
  await ctx.driver.click(ctx.tabId, byText("完成"));
  await sleep(1_500);
  return fieldOk("cover", vertPath ? "4:3 + 3:4" : "cover set");
}

async function applyCovers(ctx: AdapterRunContext): Promise<FieldDiagnostic | null> {
  const { horizontal, vertical } = splitOrientationCovers(ctx.job);
  if (!horizontal && !vertical) return null;
  if (!(await ctx.driver.click(ctx.tabId, byText("选择封面", "document.body", true)))) {
    return fieldMissing("cover", "Douyin cover button not found");
  }
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${COVER_INPUT})`, { timeoutMs: 15_000 }))) {
    return fieldMissing("cover", "Cover dialog did not open");
  }
  return uploadCoverAssets(ctx, horizontal?.localPath ?? null, vertical?.localPath ?? null);
}

export const douyinAdapter: PlatformAdapter = {
  id: "douyin",
  displayName: "Douyin",
  composeUrl: () => "https://creator.douyin.com/creator-micro/content/upload",
  loginCheck: {
    urlPatterns: [/\/login/iu],
    domExpr: `/扫码登录/.test(document.body.innerText) && /验证码登录|密码登录/.test(document.body.innerText)`,
  },
  readyExpr: () => `!!document.querySelector('input[type=file]')`,
  async uploadInitialMedia(ctx) {
    const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
    if (!video?.localPath) return [fieldMissing("video", "Douyin requires a local video file")];
    await ctx.driver.setFiles(ctx.tabId, `document.querySelector('input[type=file]')`, [video.localPath]);
    const formReady = await ctx.driver.waitFor(ctx.tabId, `!!(${TITLE})`, { timeoutMs: 30_000 });
    if (!formReady) return [fieldMissing("video", "Douyin form did not appear after video upload")];
    await sleep(1_200);
    return [fieldOk("video", video.fileName)];
  },
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;
    results.push(
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE,
        value: payload.title,
        maxLength: 30,
      }),
      await fillProseText(ctx, {
        field: "body",
        elemExpr: EDITOR,
        text: sliceCodePoints(payload.plainText, 1_000),
      }),
    );
    if (payload.tags.length > 0) {
      await ctx.driver.pressKey(ctx.tabId, "Enter");
      const { picked } = await pickTopicsAutocomplete(ctx, {
        topics: payload.tags,
        itemsExpr: `[...document.querySelectorAll('[class*=mention-suggest] [class*=tag-hash]')]`,
        realClick: true,
        maxTopics: 5,
      });
      const mentions = await ctx.driver.evaluate<number>(
        ctx.tabId,
        `new Set([...document.querySelectorAll('[data-mention]')].map((e) => e.innerText.trim()).filter(Boolean)).size`,
      );
      results.push(
        fieldOk("tags", `${mentions || picked.length}/${Math.min(payload.tags.length, 5)} topics`),
      );
    }
    const cover = await applyCovers(ctx);
    if (cover) results.push(cover);
    if (payload.scheduledAt) results.push(await applySchedule(ctx, payload.scheduledAt));
    return results;
  },
  uploadDoneExpr: `!document.body.innerText.includes('上传过程中')`,
  publishButtonExpr: byText("发布"),
};
