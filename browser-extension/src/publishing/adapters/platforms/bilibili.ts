import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
  normalizeUniqueTags,
  type PlatformAdapter,
  resolveCoverImageAsset,
} from "../../composer/adapter-contract";
import { byText, q } from "../../composer/dom-expr";
import { fillControlledField, sliceCodePoints } from "../../composer/editor-strategies";
import { pad2, toBeijingTime } from "../../composer/schedule-time";
import { repeatUntil, runSequential, sleep } from "../../drivers/driver-contract";

const TITLE = q('input[placeholder="请输入稿件标题"]');
const TAG_INPUT = q('input[placeholder="按回车键Enter创建标签"]');
const TAGS_EXPR = `[...document.querySelectorAll('.tag-pre-wrp .label-item-v2-content')].map((e) => e.innerText.trim())`;
const COVER_SET = `(() => { const e = document.querySelector('.cover-module-main .cover-empty'); return !e || !e.offsetParent; })()`;
const IMG_INPUT = `[...document.querySelectorAll('input[type=file]')].find((i) => /image\\/png/.test(i.accept)) || null`;

async function applyCover(ctx: AdapterRunContext, coverPath: string): Promise<FieldDiagnostic> {
  return ctx.driver.withFocus(ctx.tabId, async () => {
    const ok = await repeatUntil(2, async () => {
      await ctx.driver.evaluate(
        ctx.tabId,
        `(() => {
          const open = [...document.querySelectorAll('*')].some((e) => e.childElementCount === 0 && e.textContent.trim() === '封面制作' && e.getClientRects().length);
          if (!open) document.querySelector('.cover-module-main .cover-empty, .cover-module-main .cover-slot')?.click();
          return true;
        })()`,
      );
      if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${IMG_INPUT})`, { timeoutMs: 15_000 }))) return false;
      await sleep(900);
      await ctx.driver.evaluate(
        ctx.tabId,
        `(() => {
          const c = document.querySelector('.operation .sync');
          if (c && c.querySelector('input')?.value !== 'true') c.querySelector('label.sync-checkbox')?.click();
          return true;
        })()`,
      );
      await sleep(400);
      await ctx.driver.setFiles(ctx.tabId, IMG_INPUT, [coverPath]);
      await sleep(4_000);
      await ctx.driver.click(ctx.tabId, byText("完成"));
      await sleep(2_000);
      return ctx.driver.evaluate<boolean>(ctx.tabId, COVER_SET);
    });
    return ok ? fieldOk("cover", "4:3 + 16:9 synced") : fieldMismatch("cover", "4:3 cover", "not set");
  });
}

async function applySchedule(ctx: AdapterRunContext, epochMs: number): Promise<FieldDiagnostic> {
  const s = toBeijingTime(epochMs);
  const tc = ".time-container";
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const w = document.querySelector('${tc} .switch-container'); if (w && !w.classList.contains('switch-container-active')) w.click(); return true; })()`,
  );
  if (
    !(await ctx.driver.waitFor(ctx.tabId, `!!document.querySelector('${tc} .date-picker-date')`, {
      timeoutMs: 5_000,
    }))
  ) {
    return fieldMissing("schedule", "Bilibili schedule switch did not open");
  }
  await ctx.driver.fireMouseSeq(ctx.tabId, `document.querySelector('${tc} .date-picker-date')`);
  await sleep(450);
  const wantMonth = `${s.y}年${s.m}月`;
  await repeatUntil(3, async () => {
    const title = await ctx.driver.evaluate<string>(
      ctx.tabId,
      `(document.querySelector('${tc} .date-picker-nav-title')?.textContent || '').trim()`,
    );
    if (title === wantMonth) return true;
    await ctx.driver.fireMouseSeq(ctx.tabId, `document.querySelector('${tc} .next-btn-day')`);
    await sleep(350);
    return false;
  });
  await ctx.driver.fireMouseSeq(
    ctx.tabId,
    `[...document.querySelectorAll('${tc} .date-wrp .date-item, ${tc} .date-wrp .date-item-selected')].find((e) => e.textContent.trim() === '${s.d}') || null`,
  );
  await sleep(450);
  await ctx.driver.fireMouseSeq(ctx.tabId, `document.querySelector('${tc} .date-picker-timer')`);
  await sleep(450);
  const col = (idx: number, val: number) =>
    `[...(document.querySelectorAll('${tc} .time-picker-panel-select-wrp')[${idx}]?.children || [])].find((e) => e.textContent.trim() === '${pad2(val)}') || null`;
  await ctx.driver.fireMouseSeq(ctx.tabId, col(0, s.hh));
  await sleep(350);
  await ctx.driver.fireMouseSeq(ctx.tabId, col(1, s.mm));
  await sleep(350);
  await ctx.driver.fireMouseSeq(ctx.tabId, `document.querySelector('${tc} .date-picker-timer')`);
  await sleep(350);
  const got = await ctx.driver.evaluate<string>(
    ctx.tabId,
    `[...document.querySelectorAll('${tc} .date-show')].map((e) => e.textContent.trim()).join(' ')`,
  );
  return got === s.text ? fieldOk("schedule", got) : fieldMismatch("schedule", s.text, got || "unset");
}

async function fillDescription(ctx: AdapterRunContext, plainText: string): Promise<FieldDiagnostic | null> {
  const descText = sliceCodePoints(plainText.trim(), 2_000);
  if (!descText) return null;
  const len = await ctx.driver.evaluate<number | null>(
    ctx.tabId,
    `(() => {
      const ed = [...document.querySelectorAll('.ql-editor')].find((e) => (e.dataset.placeholder || '').startsWith('填写更全面')) || document.querySelector('.ql-editor');
      const q = ed && ed.closest('.ql-container')?.__quill;
      if (!q) return null;
      q.setText(${JSON.stringify(descText)});
      return (ed.innerText || '').trim().length;
    })()`,
  );
  return len != null && len > 0
    ? fieldOk("body", `${len} chars`)
    : fieldMissing("body", "Quill description editor not found");
}

async function fillTags(ctx: AdapterRunContext, rawTags: readonly string[]): Promise<FieldDiagnostic | null> {
  const tags = normalizeUniqueTags(rawTags, 10).map((t) => sliceCodePoints(t, 20));
  if (tags.length === 0) return null;

  await repeatUntil(12, async () => {
    const removed = await ctx.driver.evaluate<number>(
      ctx.tabId,
      `(() => { const c = document.querySelector('.tag-pre-wrp .label-item-v2-container svg.close'); if (!c) return 0; c.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 1; })()`,
    );
    if (!removed) return true;
    await sleep(250);
    return false;
  });

  await runSequential(tags, async (tag) => {
    const before = (await ctx.driver.evaluate<string[]>(ctx.tabId, TAGS_EXPR)).length;
    await ctx.driver.evaluate(ctx.tabId, `(${TAG_INPUT})?.focus()`);
    await ctx.driver.insertText(ctx.tabId, tag);
    await sleep(400);
    await ctx.driver.pressKey(ctx.tabId, "Enter");
    await sleep(750);
    const after = await ctx.driver.evaluate<string[]>(ctx.tabId, TAGS_EXPR);
    if (after.length <= before) {
      await ctx.driver.evaluate(
        ctx.tabId,
        `(() => { const i = ${TAG_INPUT}; if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } })()`,
      );
    }
  });
  const finalTags = await ctx.driver.evaluate<string[]>(ctx.tabId, TAGS_EXPR);
  return finalTags.length > 0
    ? fieldOk("tags", `${finalTags.length}/${tags.length} tags`)
    : fieldMissing("tags", "No Bilibili tags were accepted");
}

export const bilibiliAdapter: PlatformAdapter = {
  id: "bilibili",
  displayName: "Bilibili",
  composeUrl: () => "https://member.bilibili.com/platform/upload/video/frame",
  loginCheck: { urlPatterns: [/passport\.bilibili\.com/iu, /login/iu] },
  readyExpr: () => `!!document.querySelector('.bcc-upload-wrapper input[type=file]')`,
  async uploadInitialMedia(ctx) {
    const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
    if (!video?.localPath) return [fieldMissing("video", "Bilibili requires a local video file")];
    await ctx.driver.setFiles(ctx.tabId, `document.querySelector('.bcc-upload-wrapper input[type=file]')`, [
      video.localPath,
    ]);
    const formReady = await ctx.driver.waitFor(ctx.tabId, `!!(${TITLE})`, { timeoutMs: 30_000 });
    if (!formReady) return [fieldMissing("video", "Video form did not appear after upload")];
    await sleep(1_200);
    return [fieldOk("video", video.fileName)];
  },
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;
    const cover = resolveCoverImageAsset(ctx.job);
    if (cover?.localPath) results.push(await applyCover(ctx, cover.localPath));
    results.push(
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE,
        value: payload.title,
        maxLength: 80,
        preferSetter: true,
      }),
    );
    const desc = await fillDescription(ctx, payload.plainText);
    if (desc) results.push(desc);
    const tagDiag = await fillTags(ctx, payload.tags);
    if (tagDiag) results.push(tagDiag);
    if (payload.scheduledAt) results.push(await applySchedule(ctx, payload.scheduledAt));
    return results;
  },
  uploadDoneExpr: `document.body.innerText.includes('上传完成')`,
  publishButtonExpr: `document.querySelector('.submit-add') || ${byText("立即投稿")}`,
};
