import { sleep } from "../../drivers/driver-contract";
import {
  type AdapterJob,
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
  type PlatformAdapter,
  resolveCoverImageAsset,
} from "../../engine/adapter-contract";
import { byText, qAny } from "../../engine/dom-expr";
import { fillControlledField, fillProseText, sliceCodePoints } from "../../engine/editor-strategies";
import { toBeijingTime } from "../../engine/schedule-time";
import { pickTopicsAutocomplete } from "../../engine/topic-helpers";

const TITLE = qAny([
  'input[placeholder="填写标题会有更多赞哦"]',
  'input[placeholder*="填写标题"]',
  "input.d-text",
]);
const EDITOR = qAny([".tiptap.ProseMirror", "#quillEditor .ql-editor", "#post-textarea"]);

function isVideoJob(job: AdapterJob): boolean {
  return job.assets.some((a) => a.mimeType.startsWith("video/"));
}

async function applySchedule(ctx: AdapterRunContext, epochMs: number): Promise<FieldDiagnostic> {
  const s = toBeijingTime(epochMs);
  const sw = `document.querySelector('.post-time-switch-container .d-switch-simulator')`;
  const input = `document.querySelector('.post-time-wrapper .d-datepicker-input-filter input')`;
  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${sw})`))) {
    return fieldMissing("schedule", "Xiaohongshu schedule switch not found");
  }
  const checked = await ctx.driver.evaluate<boolean>(ctx.tabId, `(${sw}).classList.contains('checked')`);
  if (!checked) await ctx.driver.fireMouseSeq(ctx.tabId, sw);
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${input})`, { timeoutMs: 5_000 }))) {
    return fieldMissing("schedule", "Schedule datetime input did not appear");
  }
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const i = ${input}; i.focus(); i.select(); return true; })()`,
  );
  await ctx.driver.insertText(ctx.tabId, s.text);
  await sleep(350);
  await ctx.driver.pressKey(ctx.tabId, "Enter");
  await sleep(450);
  await ctx.driver.evaluate(ctx.tabId, `(${input}).blur()`);
  await sleep(400);
  const got = await ctx.driver.evaluate<string>(ctx.tabId, `(${input}).value || ''`);
  return got === s.text ? fieldOk("schedule", got) : fieldMismatch("schedule", s.text, got || "unset");
}

export const xiaohongshuAdapter: PlatformAdapter = {
  id: "xiaohongshu",
  displayName: "Xiaohongshu",
  composeUrl: (job) =>
    isVideoJob(job)
      ? "https://creator.xiaohongshu.com/publish/publish?source=official&target=video"
      : "https://creator.xiaohongshu.com/publish/publish?from=tab_switch&target=image",
  loginCheck: {
    urlPatterns: [/\/login/iu],
    domExpr: `!!document.querySelector('.login-box-container, .qrcode-img, input[placeholder*="手机号"]')`,
  },
  readyExpr: () => `!!document.querySelector('input[type=file]') || !!(${TITLE})`,
  async uploadInitialMedia(ctx) {
    const formOpen = await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${TITLE})`);
    if (formOpen) return [];
    const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/") && Boolean(a.localPath));
    const images = ctx.job.assets
      .filter((a) => a.mimeType.startsWith("image/") && Boolean(a.localPath))
      .slice(0, 18);
    const chosen = video ? [video] : images;
    if (chosen.length === 0) {
      return [fieldMissing("media", "Xiaohongshu requires at least 1 image or video before form appears")];
    }
    const paths = chosen.map((a) => a.localPath);
    const fileInputExpr = video
      ? `document.querySelector('input.upload-input[type=file], input[type=file][accept*=mp4], input[type=file]')`
      : `document.querySelector('input.upload-input[type=file], input[type=file][accept*=image], input[type=file]')`;
    await ctx.driver.setFiles(ctx.tabId, fileInputExpr, paths);
    const formReady = await ctx.driver.waitFor(ctx.tabId, `!!(${TITLE})`, { timeoutMs: 30_000 });
    if (!formReady) {
      return [fieldMissing(video ? "video" : "images", "Note editor did not appear after media upload")];
    }
    await sleep(1_200);
    await ctx.driver.click(ctx.tabId, byText("我知道了"));
    return [fieldOk(video ? "video" : "images", `${paths.length} file(s)`)];
  },
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;
    results.push(
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE,
        value: payload.title,
        maxLength: 20,
        preferSetter: true,
      }),
    );
    results.push(
      await fillProseText(ctx, {
        field: "body",
        elemExpr: EDITOR,
        text: sliceCodePoints(payload.plainText, 1_000),
      }),
    );

    if (payload.tags.length > 0) {
      await ctx.driver.pressKey(ctx.tabId, "Enter");
      await ctx.driver.pressKey(ctx.tabId, "Enter");
      const { picked, plain } = await pickTopicsAutocomplete(ctx, {
        topics: payload.tags,
        itemsExpr: `[...document.querySelectorAll('.item')]`,
        maxTopics: 10,
      });
      results.push(
        fieldOk("tags", `${picked.length} linked${plain.length > 0 ? `, ${plain.length} plain` : ""}`),
      );
    }

    if (payload.scheduledAt) {
      results.push(await applySchedule(ctx, payload.scheduledAt));
    }
    return results;
  },
  uploadDoneExpr: (job) =>
    isVideoJob(job)
      ? `(() => {
    const t = document.body.innerText;
    return !t.includes('上传中') && !t.includes('取消上传') && !!document.querySelector('.cover .default');
  })()`
      : null,
  async afterUpload(ctx) {
    if (!isVideoJob(ctx.job)) return [];
    const cover = resolveCoverImageAsset(ctx.job);
    if (!cover?.localPath) return [];
    await ctx.driver.hover(ctx.tabId, `document.querySelector('.cover .default')`);
    await sleep(600);
    if (!(await ctx.driver.click(ctx.tabId, `document.querySelector('.cover-edit-entry-text')`))) {
      return [fieldMissing("cover", "Cover edit button not found")];
    }
    const imgInput = `[...document.querySelectorAll('input[type=file]')].find((i) => /image/.test(i.accept)) || null`;
    if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${imgInput})`, { timeoutMs: 20_000 }))) {
      return [fieldMissing("cover", "Cover modal did not open")];
    }
    await sleep(1_200);
    await ctx.driver.setFiles(ctx.tabId, imgInput, [cover.localPath]);
    await sleep(3_000);
    await ctx.driver.click(ctx.tabId, byText("裁剪"));
    await sleep(800);
    await ctx.driver.click(ctx.tabId, `(${byText("3:4")})?.parentElement || null`);
    await sleep(1_000);
    await ctx.driver.click(ctx.tabId, byText("完成"));
    await sleep(2_000);
    const passed = await ctx.driver.evaluate<boolean>(
      ctx.tabId,
      `document.body.innerText.includes('封面效果评估通过')`,
    );
    return [fieldOk("cover", passed ? "3:4 passed" : "3:4 applied")];
  },
  publishButtonExpr: `document.querySelector('button.publishBtn, button[class*="publish"]') || ${byText("发布")}`,
};
