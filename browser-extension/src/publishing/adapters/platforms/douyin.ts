import { sleep } from "../../drivers/driver-contract";
import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
  type PlatformAdapter,
  resolveCoverImageAsset,
} from "../../engine/adapter-contract";
import { byText, q } from "../../engine/dom-expr";
import { fillControlledField, fillProseText, sliceCodePoints } from "../../engine/editor-strategies";
import { toBeijingTime } from "../../engine/schedule-time";
import { pickTopicsAutocomplete } from "../../engine/topic-helpers";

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
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const i = ${input}; i.focus(); i.select(); return true; })()`,
  );
  await ctx.driver.insertText(ctx.tabId, s.text);
  await sleep(450);
  await ctx.driver.pressKey(ctx.tabId, "Enter");
  await sleep(350);
  await ctx.driver.pressKey(ctx.tabId, "Escape");
  await sleep(350);
  await ctx.driver.evaluate(ctx.tabId, `(${input}).blur()`);
  await sleep(350);
  const got = await ctx.driver.evaluate<string>(ctx.tabId, `(${input}).value || ''`);
  return got === s.text ? fieldOk("schedule", got) : fieldMismatch("schedule", s.text, got || "unset");
}

function pickCoverPaths(ctx: AdapterRunContext): { horizPath: string | null; vertPath: string | null } {
  const covers = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/") && Boolean(a.localPath));
  const primary = resolveCoverImageAsset(ctx.job);
  const horiz = covers.find((a) => (a.width ?? 0) > (a.height ?? 0)) ?? primary;
  const vert = covers.find((a) => (a.height ?? 0) > (a.width ?? 0));
  return { horizPath: horiz?.localPath ?? null, vertPath: vert?.localPath ?? null };
}

async function applyCovers(ctx: AdapterRunContext): Promise<FieldDiagnostic | null> {
  const { horizPath, vertPath } = pickCoverPaths(ctx);
  if (!horizPath && !vertPath) return null;
  if (!(await ctx.driver.click(ctx.tabId, byText("选择封面", "document.body", true)))) return null;
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${COVER_INPUT})`, { timeoutMs: 15_000 }))) {
    return fieldMissing("cover", "Cover dialog did not open");
  }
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
