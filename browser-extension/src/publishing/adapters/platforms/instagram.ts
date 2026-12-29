import { repeatUntil, sleep } from "../../drivers/driver-contract";
import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
  normalizeUniqueTags,
  type PlatformAdapter,
  resolveCoverImageAsset,
} from "../../engine/adapter-contract";
import { anyText } from "../../engine/dom-expr";
import { fillProseText, sliceCodePoints } from "../../engine/editor-strategies";
import { pad2, toLocalTime } from "../../engine/schedule-time";

const DLG_TEXT = `[...document.querySelectorAll('[role=dialog]')].map((d) => d.innerText).join('\\n')`;
const svgByLabels = (labels: readonly string[]) =>
  `(${JSON.stringify(labels)}.map((l) => [...document.querySelectorAll('svg[aria-label="' + l + '"]')].filter((e) => e.getClientRects().length > 0).at(-1)).find(Boolean) || null)`;
const NEW_POST_SVG = svgByLabels(["新帖子", "New post"]);
const CROP_SVG = svgByLabels(["选择“裁剪”", "Select crop", "Select Crop"]);
const CAPTION = `document.querySelector('[role=dialog] [contenteditable=true]')`;
const ENGLISH_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const POLARIS_UPLOAD_PATCH = `(async () => {
  let m;
  try { m = require('PolarisInstajax'); } catch { return 'no-module'; }
  if (m.__knovumPatched) return 'already';
  const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /\\.js(\\?|$)/.test(u));
  let buggy = false;
  for (const u of urls) {
    try {
      const t = await (await fetch(u, { cache: 'force-cache' })).text();
      if (t.includes('rupload_igvideo/') && /JSON\\.parse\\(String\\(\\w\\)\\)\\.offset/.test(t)) {
        buggy = true;
        break;
      }
    } catch {}
  }
  if (!buggy) return 'fixed';
  const orig = m.get_UNTYPED;
  m.get_UNTYPED = function (url) {
    const p = orig.apply(this, arguments);
    return String(url).includes('rupload_igvideo')
      ? p.then((r) => (r && typeof r === 'object' ? JSON.stringify(r) : r))
      : p;
  };
  m.__knovumPatched = true;
  return 'patched';
})()`;

async function applySchedule(ctx: AdapterRunContext, epochMs: number): Promise<FieldDiagnostic> {
  const s = toLocalTime(epochMs);
  const labelExpr = anyText(["定时发布内容", "Schedule this post", "Schedule post"]);
  const switchExpr = `(() => {
    let c = ${labelExpr};
    for (let i = 0; i < 4 && c; i += 1) {
      c = c.parentElement;
      const b = c && c.querySelector('input[role=switch], input[type=checkbox]');
      if (b) return b;
    }
    return null;
  })()`;
  const on = await ctx.driver.evaluate<boolean | null>(
    ctx.tabId,
    `(() => { const b = ${switchExpr}; return b ? b.checked : null; })()`,
  );
  if (on === null) return fieldMissing("schedule", "Instagram schedule switch not found");
  if (!on) {
    await ctx.driver.click(ctx.tabId, switchExpr);
    await sleep(600);
  }
  const hoursExpr = `document.querySelector('[role=dialog] input[aria-label=Hours]')`;
  const minsExpr = `document.querySelector('[role=dialog] input[aria-label=Minutes]')`;
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${hoursExpr})`, { timeoutMs: 8_000 }))) {
    return fieldMissing("schedule", "Instagram schedule time inputs did not appear");
  }

  const dateBtn = `[...document.querySelectorAll('[role=dialog] *')].filter((e) => e.childElementCount === 0 && /^\\d{4}年\\d{1,2}月\\d{1,2}日|^[A-Z][a-z]+day, /.test(e.textContent.trim())).at(-1) || null`;
  await ctx.driver.click(ctx.tabId, dateBtn);
  const cal = `[...document.querySelectorAll('[role=dialog]')].find((d) => d.querySelector('[role=grid]')) || null`;
  if (await ctx.driver.waitFor(ctx.tabId, `!!(${cal})`, { timeoutMs: 5_000 })) {
    const wantMonths = new Set([`${s.y}年${s.m}月`, `${ENGLISH_MONTHS[s.m - 1] ?? ""} ${s.y}`]);
    await repeatUntil(12, async () => {
      const head = await ctx.driver.evaluate<string>(
        ctx.tabId,
        `((${cal}).innerText.match(/\\d{4}年\\d{1,2}月|[A-Z][a-z]+\\s+\\d{4}/) || [''])[0]`,
      );
      if (wantMonths.has(head)) return true;
      await ctx.driver.click(
        ctx.tabId,
        `document.querySelector('button[aria-label="Next month"], button[aria-label="下个月"]')`,
      );
      await sleep(500);
      return false;
    });
    const dayCell = `(() => {
      const cells = [...(${cal}).querySelectorAll('[role=gridcell]')];
      const start = cells.findIndex((e) => e.innerText.trim() === '1');
      return cells.slice(Math.max(0, start)).find((e) => e.innerText.trim() === '${s.d}' && e.getAttribute('aria-disabled') !== 'true') || null;
    })()`;
    await ctx.driver.click(ctx.tabId, dayCell);
    await sleep(600);
  }

  await ctx.driver.click(ctx.tabId, hoursExpr);
  await ctx.driver.typeDigits(ctx.tabId, pad2(s.hh));
  await ctx.driver.click(ctx.tabId, minsExpr);
  await ctx.driver.typeDigits(ctx.tabId, pad2(s.mm));
  await ctx.driver.click(ctx.tabId, labelExpr);
  await sleep(500);
  return fieldOk("schedule", s.text);
}

async function advanceThroughCropAndCover(
  ctx: AdapterRunContext,
  cover?: { localPath: string; fileName: string },
): Promise<FieldDiagnostic | null> {
  if (
    await ctx.driver.evaluate<boolean>(ctx.tabId, `/Reels 的形式分享|shared as reels/i.test(${DLG_TEXT})`)
  ) {
    await ctx.driver.click(ctx.tabId, anyText(["确定", "OK"]));
    await sleep(500);
  }
  await ctx.driver.click(ctx.tabId, CROP_SVG);
  await sleep(400);
  await ctx.driver.click(ctx.tabId, anyText(["原版", "Original"]));
  await sleep(400);
  await ctx.driver.click(ctx.tabId, CROP_SVG);
  await sleep(400);
  await ctx.driver.click(ctx.tabId, anyText(["继续", "Next"]));
  await sleep(1_500);
  let coverDiag: FieldDiagnostic | null = null;
  if (cover?.localPath) {
    const coverInput = `document.querySelector('[role=dialog] input[type=file][accept*="image"]')`;
    if (await ctx.driver.waitFor(ctx.tabId, `!!(${coverInput})`, { timeoutMs: 15_000 })) {
      await ctx.driver.setFiles(ctx.tabId, coverInput, [cover.localPath]);
      await sleep(2_500);
      coverDiag = fieldOk("cover", cover.fileName);
    } else {
      coverDiag = fieldMissing("cover", "Instagram Reels cover input did not appear");
    }
  }
  await ctx.driver.click(ctx.tabId, anyText(["继续", "Next"]));
  return coverDiag;
}

function resolveInstagramMedia(ctx: AdapterRunContext) {
  const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/") && Boolean(a.localPath));
  const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/") && Boolean(a.localPath));
  return { video, media: video ? [video] : images.slice(0, 10) };
}

export const instagramAdapter: PlatformAdapter = {
  id: "instagram",
  displayName: "Instagram",
  composeUrl: () => "https://www.instagram.com/",
  loginCheck: {
    urlPatterns: [/\/accounts\/login/iu],
    domExpr: `!!document.querySelector('input[name="username"], input[name="email"], input[type="password"]')`,
  },
  readyExpr: () => `!!(${NEW_POST_SVG})`,
  async uploadInitialMedia(ctx) {
    const { video, media } = resolveInstagramMedia(ctx);
    if (media.length === 0) return [fieldMissing("media", "Instagram requires at least 1 video or image")];

    await ctx.driver.click(ctx.tabId, NEW_POST_SVG);
    await sleep(800);
    const postItem = anyText(["帖子", "Post"], 400);
    if (await ctx.driver.waitFor(ctx.tabId, `!!(${postItem})`, { timeoutMs: 8_000 })) {
      await sleep(600);
      await ctx.driver.click(ctx.tabId, postItem);
    }
    const fileInput = `document.querySelector('[role=dialog] input[type=file]')`;
    if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${fileInput})`, { timeoutMs: 18_000 }))) {
      return [fieldMissing("media", "Instagram create modal did not open")];
    }
    await ctx.driver.setFiles(
      ctx.tabId,
      fileInput,
      media.map((m) => m.localPath),
    );
    if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${CROP_SVG})`, { timeoutMs: 90_000, intervalMs: 1_000 }))) {
      return [fieldMismatch("media", "crop stage", "did not load")];
    }
    await sleep(1_200);
    const coverAsset = video ? resolveCoverImageAsset(ctx.job) : null;
    const coverDiag = await advanceThroughCropAndCover(ctx, coverAsset ?? undefined);
    if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${CAPTION})`, { timeoutMs: 25_000 }))) {
      return [fieldMissing("body", "Instagram caption step did not open")];
    }
    const mediaResults: FieldDiagnostic[] = [
      fieldOk(video ? "video" : "images", `${media.length} file(s) · Original ratio`),
    ];
    if (coverDiag) mediaResults.push(coverDiag);
    return mediaResults;
  },
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;
    const cleanTags = normalizeUniqueTags(payload.tags, 30);
    const tagsLine = cleanTags.length > 0 ? `\n\n${cleanTags.map((t) => `#${t}`).join(" ")}` : "";
    const caption = sliceCodePoints(`${payload.plainText.trim()}${tagsLine}`, 2_200);
    await ctx.driver.click(ctx.tabId, CAPTION);
    results.push(await fillProseText(ctx, { field: "body", elemExpr: CAPTION, text: caption }));
    await ctx.driver.click(ctx.tabId, anyText(["新 Reels", "New reel", "创建新帖子", "Create new post"]));

    await ctx.driver.evaluate(ctx.tabId, POLARIS_UPLOAD_PATCH).catch(() => undefined);
    if (payload.scheduledAt) results.push(await applySchedule(ctx, payload.scheduledAt));
    return results;
  },
  publishButtonExpr: anyText(["预设发布时间", "Schedule", "分享", "Share"]),
};
