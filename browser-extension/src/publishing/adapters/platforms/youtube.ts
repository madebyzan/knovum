import {
  type AdapterJob,
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
  normalizeUniqueTags,
  type PlatformAdapter,
  resolveCoverImageAsset,
} from "../../composer/adapter-contract";
import { deepQ, deepQAll, deepQAny } from "../../composer/dom-expr";
import { fillProseText, sliceCodePoints } from "../../composer/editor-strategies";
import { appendHashtags } from "../../composer/publish-primitives";
import { toLocalTime } from "../../composer/schedule-time";
import { runSequential, sleep } from "../../drivers/driver-contract";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function hasVideo(job: AdapterJob): boolean {
  return job.assets.some((a) => a.mimeType.startsWith("video/") && Boolean(a.localPath));
}

function sanitizeYoutubeText(raw: string): string {
  return raw.replace(/</gu, "‹").replace(/>/gu, "›");
}

const STUDIO_BOX = (idx: number) => `${deepQAll("#textbox[contenteditable]")}[${idx}] || null`;
const TAG_INPUT = deepQAny(['input[aria-label="标签"]', 'input[aria-label="Tags"]']);
const TAG_CHIP_COUNT = `${deepQAll("ytcp-free-text-chip-bar ytcp-chip, ytcp-chip-bar ytcp-chip")}.length`;

async function setYoutubeScheduleDate(
  ctx: AdapterRunContext,
  trigger: string,
  s: ReturnType<typeof toLocalTime>,
): Promise<string> {
  const curDate = await ctx.driver.evaluate<string>(ctx.tabId, `((${trigger})?.innerText || '').trim()`);
  const dateText = /年/u.test(curDate)
    ? `${s.y}年${s.m}月${s.d}日`
    : `${SHORT_MONTHS[s.m - 1] ?? ""} ${s.d}, ${s.y}`;
  if (curDate === dateText) return dateText;
  await ctx.driver.evaluate(ctx.tabId, `(${trigger})?.click()`);
  await sleep(900);
  const dateInput = `${deepQAll("ytcp-date-picker input, tp-yt-paper-dialog input")}.find((i) => i.getClientRects().length > 0 && /年|\\d{4}/.test(i.value)) || null`;
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const i = ${dateInput}; if (i) { i.focus(); i.select(); } return true; })()`,
  );
  await ctx.driver.insertText(ctx.tabId, dateText);
  await sleep(300);
  await ctx.driver.pressKey(ctx.tabId, "Enter");
  await sleep(500);
  await ctx.driver.pressKey(ctx.tabId, "Escape");
  await sleep(350);
  return dateText;
}

async function applySchedule(ctx: AdapterRunContext, epochMs: number): Promise<FieldDiagnostic> {
  const s = toLocalTime(epochMs);
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const r = ${deepQ("tp-yt-paper-radio-button[name=VIDEO_MADE_FOR_KIDS_NOT_MFK]")}; if (r && r.getAttribute('aria-checked') !== 'true') r.click(); return true; })()`,
  );
  await sleep(700);
  await ctx.driver.evaluate(ctx.tabId, `(${deepQ("button[test-id=REVIEW]")})?.click()`);
  const expandBtn = deepQ("#second-container-expand-button");
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${expandBtn})`, { timeoutMs: 10_000 }))) {
    return fieldMissing("schedule", "YouTube Visibility step did not open");
  }
  await sleep(700);
  const trigger = deepQ("#datepicker-trigger");
  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${trigger})`))) {
    await ctx.driver.evaluate(ctx.tabId, `(${expandBtn})?.click()`);
  }
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${trigger})`, { timeoutMs: 5_000 }))) {
    return fieldMissing("schedule", "YouTube scheduler did not expand");
  }
  const dateText = await setYoutubeScheduleDate(ctx, trigger, s);
  const timeInput = deepQ("ytcp-visibility-scheduler input, ytcp-datetime-picker input");
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const i = ${timeInput}; if (i) { i.focus(); i.select(); } return true; })()`,
  );
  await ctx.driver.insertText(ctx.tabId, s.hm);
  await sleep(300);
  await ctx.driver.pressKey(ctx.tabId, "Enter");
  await sleep(500);
  const got = await ctx.driver.evaluate<string>(
    ctx.tabId,
    `(((${trigger})?.innerText || '').trim() + ' ' + ((${timeInput})?.value || '').trim()).trim()`,
  );
  const dateMatched = got.includes(dateText) || (got.includes(String(s.y)) && got.includes(String(s.d)));
  return dateMatched && got.includes(s.hm)
    ? fieldOk("schedule", got)
    : fieldMismatch("schedule", `${dateText} ${s.hm}`, got || "unset");
}

async function fillStudioTags(
  ctx: AdapterRunContext,
  rawTags: readonly string[],
): Promise<FieldDiagnostic | null> {
  const tags = normalizeUniqueTags(rawTags, 15).map(sanitizeYoutubeText);
  if (tags.length === 0) return null;
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const b = ${deepQ("#toggle-button")}; if (b && !(${TAG_INPUT})) b.click(); return true; })()`,
  );
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${TAG_INPUT})`, { timeoutMs: 8_000 }))) {
    return fieldMissing("tags", "YouTube Studio tag input not found");
  }
  const beforeCount = Number((await ctx.driver.evaluate<number>(ctx.tabId, TAG_CHIP_COUNT)) || 0);
  await ctx.driver.evaluate(ctx.tabId, `(${TAG_INPUT})?.focus()`);
  await runSequential(tags, async (clean) => {
    await ctx.driver.insertText(ctx.tabId, clean);
    await sleep(180);
    await ctx.driver.pressKey(ctx.tabId, "Enter");
    await sleep(250);
  });
  const afterCount = Number((await ctx.driver.evaluate<number>(ctx.tabId, TAG_CHIP_COUNT)) || 0);
  const accepted = Math.max(0, afterCount - beforeCount);
  return accepted > 0
    ? fieldOk("tags", `${accepted}/${tags.length} tags`)
    : fieldMismatch("tags", `${tags.length} tags`, "0 accepted", "YouTube Studio did not accept tag chips");
}

async function fillStudioVideoFields(ctx: AdapterRunContext): Promise<FieldDiagnostic[]> {
  const { payload } = ctx.job;
  const thumb = resolveCoverImageAsset(ctx.job);
  const safeTitle = sliceCodePoints(sanitizeYoutubeText(payload.title), 100);
  const safeDesc = sliceCodePoints(
    sanitizeYoutubeText(appendHashtags(payload.plainText, payload.tags, 15)),
    5_000,
  );

  const results: FieldDiagnostic[] = [
    await fillProseText(ctx, {
      field: "title",
      elemExpr: STUDIO_BOX(0),
      text: safeTitle,
      clearFirst: true,
      directNewlines: true,
    }),
    await fillProseText(ctx, {
      field: "body",
      elemExpr: STUDIO_BOX(1),
      text: safeDesc,
      clearFirst: true,
      directNewlines: true,
    }),
  ];
  if (thumb?.localPath) {
    const thumbInput = `${deepQAll("input[type=file]")}.find((i) => /image/.test(i.accept)) || null`;
    if (await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${thumbInput})`)) {
      await ctx.driver.setFiles(ctx.tabId, thumbInput, [thumb.localPath]);
      await sleep(2_500);
      results.push(fieldOk("cover", thumb.fileName));
    } else {
      results.push(fieldMissing("cover", "YouTube thumbnail upload input not found"));
    }
  }
  const tagDiag = await fillStudioTags(ctx, payload.tags);
  if (tagDiag) results.push(tagDiag);
  if (payload.scheduledAt) results.push(await applySchedule(ctx, payload.scheduledAt));
  return results;
}

async function fillCommunityPostFields(ctx: AdapterRunContext): Promise<FieldDiagnostic[]> {
  const { payload } = ctx.job;
  const firstImg = resolveCoverImageAsset(ctx.job);
  const placeholder = deepQ("#commentbox-placeholder");
  if (await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${placeholder})`)) {
    await ctx.driver.click(ctx.tabId, placeholder);
    await sleep(350);
  }
  const editor = deepQAny([
    "ytd-backstage-post-dialog-renderer #contenteditable-root[contenteditable='true']",
    "#contenteditable-root[contenteditable='true']",
  ]);
  const postText = sanitizeYoutubeText(
    payload.title ? `${payload.title}\n\n${payload.plainText}` : payload.plainText,
  );
  const results: FieldDiagnostic[] = [
    await fillProseText(ctx, { field: "body", elemExpr: editor, text: postText }),
  ];
  if (firstImg?.localPath) {
    const addBtn = deepQAny(['button[aria-label="添加图片"]', 'button[aria-label="Add image"]']);
    await ctx.driver.click(ctx.tabId, addBtn);
    await sleep(300);
    const imgInput = deepQ("input[type=file][accept*=image]");
    if (await ctx.driver.waitFor(ctx.tabId, `!!(${imgInput})`, { timeoutMs: 5_000 })) {
      await ctx.driver.setFiles(ctx.tabId, imgInput, [firstImg.localPath]);
      results.push(fieldOk("images", firstImg.fileName));
    } else {
      results.push(fieldMissing("images", "YouTube community post image input not found"));
    }
  }
  return results;
}

export const youtubeAdapter: PlatformAdapter = {
  id: "youtube",
  displayName: "YouTube",
  composeUrl: () => "https://www.youtube.com/upload",
  loginCheck: {
    urlPatterns: [/accounts\.google\.com/iu],
    domExpr: `!!document.querySelector('input[type="email"], form[action*="signin"]')`,
  },
  readyExpr: (job) =>
    hasVideo(job)
      ? `!!(${deepQ("input[type=file][name=Filedata]")})`
      : `!!(${deepQAny(["#create-icon", "#commentbox-placeholder", "#contenteditable-root[contenteditable='true']"])})`,
  async uploadInitialMedia(ctx) {
    if (!hasVideo(ctx.job)) return [];
    const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/") && Boolean(a.localPath));
    if (!video) return [fieldMissing("video", "YouTube requires a local video file")];
    await ctx.driver.setFiles(ctx.tabId, deepQ("input[type=file][name=Filedata]"), [video.localPath]);
    const formReady = await ctx.driver.waitFor(
      ctx.tabId,
      `${deepQAll("#textbox[contenteditable]")}.length >= 2`,
      { timeoutMs: 30_000 },
    );
    if (!formReady) return [fieldMissing("video", "YouTube details form did not appear")];
    await sleep(1_500);
    return [fieldOk("video", video.fileName)];
  },
  fillFields: (ctx) => (hasVideo(ctx.job) ? fillStudioVideoFields(ctx) : fillCommunityPostFields(ctx)),
  uploadDoneExpr: (job) =>
    hasVideo(job)
      ? `(() => {
    const p = document.querySelector('ytcp-video-upload-progress');
    const t = (p && p.offsetParent ? p.innerText : '') || (document.querySelector('ytcp-multi-progress-monitor')?.innerText || '');
    return /上传完毕|Upload complete|处理|Processing|检查完毕|Checks complete/.test(t) && !/正在上传|Uploading/.test(t);
  })()`
      : null,
  publishButtonExpr: deepQAny([
    "ytcp-uploads-dialog #done-button",
    "ytcp-uploads-dialog #next-button",
    "#submit-button button",
  ]),
};
