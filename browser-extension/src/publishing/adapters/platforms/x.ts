import {
  type AdapterAsset,
  type AdapterJob,
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
  normalizeUniqueTags,
  type PlatformAdapter,
} from "../../composer/adapter-contract";
import { qAny } from "../../composer/dom-expr";
import { fillProseText } from "../../composer/editor-strategies";
import { selectPublishMedia } from "../../composer/publish-primitives";
import { toLocalTime } from "../../composer/schedule-time";
import { runSequential, sleep } from "../../drivers/driver-contract";
import { fillXArticle } from "./x-article";

function isArticleMode(job: AdapterJob): boolean {
  return job.payload.postMode === "article";
}

function editorExprAt(idx: number): string {
  return `(() => {
    const scope = document.querySelector('[role=dialog]') || document;
    const testId = scope.querySelector('[data-testid="tweetTextarea_${idx}"]');
    if (testId) return testId;
    const areas = scope.querySelectorAll('[role=dialog] textarea, textarea[placeholder*="happening"], textarea[placeholder*="发生"]');
    return areas[${idx}] || null;
  })()`;
}

function pickSegmentAssets(
  allAssets: readonly AdapterAsset[],
  assetIds: readonly string[],
  idx: number,
): readonly AdapterAsset[] {
  const matched =
    assetIds.length > 0
      ? allAssets.filter((a) => assetIds.includes(a.assetId))
      : idx === 0
        ? [...allAssets]
        : [];
  return selectPublishMedia(matched, { maxImages: 4 }).media;
}

async function applySchedule(ctx: AdapterRunContext, epochMs: number): Promise<FieldDiagnostic> {
  const s = toLocalTime(epochMs);
  const clicked = await ctx.driver.evaluate<boolean>(
    ctx.tabId,
    `(() => { const b = document.querySelector('[data-testid=scheduleOption]'); if (!b) return false; b.click(); return true; })()`,
  );
  if (
    !clicked ||
    !(await ctx.driver.waitFor(ctx.tabId, `document.querySelectorAll('[role=dialog] select').length >= 5`, {
      timeoutMs: 12_000,
    }))
  ) {
    return fieldMissing("schedule", "X schedule dialog did not open");
  }
  await sleep(450);
  const want = [s.m, s.d, s.y, s.hh, s.mm].map(String);
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => {
      const vals = ${JSON.stringify(want)};
      const selects = [...document.querySelectorAll('[role=dialog] select')].slice(0, 5);
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      selects.forEach((el, i) => {
        setter.call(el, vals[i]);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      return true;
    })()`,
  );
  const actual = await ctx.driver.evaluate<string>(
    ctx.tabId,
    `[...document.querySelectorAll('[role=dialog] select')].slice(0, 5).map((s) => Number(s.value)).join(',')`,
  );
  const expectedNums = [s.m, s.d, s.y, s.hh, s.mm].join(",");
  if (actual !== expectedNums) return fieldMismatch("schedule", expectedNums, actual || "unset");
  await sleep(400);
  await ctx.driver.evaluate(
    ctx.tabId,
    `document.querySelector('[data-testid=scheduledConfirmationPrimaryAction]')?.click()`,
  );
  await sleep(1_200);
  const label = await ctx.driver.evaluate<string>(
    ctx.tabId,
    `([...document.querySelectorAll('*')].find((e) => e.childElementCount === 0 && /Will send on|将于/.test(e.textContent))?.textContent || '').trim()`,
  );
  return label ? fieldOk("schedule", label) : fieldMismatch("schedule", s.text, "not confirmed");
}

function appendMissingTagsToFirstPost(
  text: string,
  allSegmentsText: string,
  tags: readonly string[],
): string {
  const missing = normalizeUniqueTags(tags, 3)
    .map((t) => t.replace(/\s+/gu, ""))
    .filter(
      (t) =>
        t.length > 0 &&
        !new RegExp(`#${t.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?![\\p{L}\\p{N}_])`, "iu").test(
          allSegmentsText,
        ),
    )
    .map((t) => `#${t}`);
  if (missing.length === 0) return text;
  const trimmed = text.trimEnd();
  return trimmed ? `${trimmed}\n\n${missing.join(" ")}` : missing.join(" ");
}

interface ThreadFillParams {
  readonly seg: { text: string; assetIds: readonly string[] };
  readonly idx: number;
  readonly allSegmentsText: string;
  readonly results: FieldDiagnostic[];
}

async function fillSingleThreadItem(ctx: AdapterRunContext, params: ThreadFillParams): Promise<boolean> {
  const { seg, idx, allSegmentsText, results } = params;
  if (idx > 0) {
    const addBtn = qAny([
      '[data-testid="addButton"]',
      'button[aria-label="Add another post"]',
      'button[aria-label="Add post"]',
      'button[aria-label="添加另一条帖子"]',
    ]);
    if (!(await ctx.driver.click(ctx.tabId, addBtn))) {
      results.push(fieldMissing(`thread_${idx + 1}`, "Add post button not found"));
      return false;
    }
    if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${editorExprAt(idx)})`, { timeoutMs: 8_000 }))) {
      results.push(fieldMissing(`thread_${idx + 1}`, "Next thread composer did not open"));
      return false;
    }
  }
  const textToFill =
    idx === 0 ? appendMissingTagsToFirstPost(seg.text, allSegmentsText, ctx.job.payload.tags) : seg.text;
  results.push(
    await fillProseText(ctx, {
      field: idx === 0 ? "post" : `thread_${idx + 1}`,
      elemExpr: editorExprAt(idx),
      text: textToFill,
    }),
  );
  const segAssets = pickSegmentAssets(ctx.job.assets, seg.assetIds, idx);
  if (segAssets.length > 0) {
    const mediaField = idx === 0 ? "media" : `media_${idx + 1}`;
    const fileInputExpr = `(() => {
      const scope = document.querySelector('[role=dialog]') || document;
      const all = [...scope.querySelectorAll('input[data-testid="fileInput"], input[type=file]')];
      return all[${idx}] || all.at(-1) || null;
    })()`;
    if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${fileInputExpr})`))) {
      results.push(fieldMissing(mediaField, "X media file input not found"));
    } else {
      await ctx.driver.setFiles(
        ctx.tabId,
        fileInputExpr,
        segAssets.map((a) => a.localPath),
      );
      results.push(fieldOk(mediaField, `${segAssets.length} file(s)`));
      await sleep(segAssets[0]!.mimeType.startsWith("video/") ? 2_500 : 700);
    }
  }
  return true;
}

export const xAdapter: PlatformAdapter = {
  id: "x",
  displayName: "X",
  composeUrl: (job) => (isArticleMode(job) ? "https://x.com/compose/articles" : "https://x.com/compose/post"),
  loginCheck: {
    urlPatterns: [/\/i\/flow\/login/iu, /\/i\/jf\/onboarding/iu, /mode=login/iu, /\/login/iu],
    domExpr: `!!document.querySelector('input[autocomplete="username"], [data-testid="LoginForm_Login_Button"]')`,
  },
  readyExpr: (job) =>
    isArticleMode(job) ? `!!document.querySelector('[data-testid="composer"]')` : `!!(${editorExprAt(0)})`,
  async fillFields(ctx) {
    if (isArticleMode(ctx.job)) return fillXArticle(ctx);
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;
    const segments =
      payload.threadItems.length > 0
        ? payload.threadItems
        : [{ id: "single", text: payload.plainText, assetIds: payload.assetIds }];

    const allSegmentsText = segments.map((s) => s.text).join("\n");
    let stopped = false;
    await runSequential(segments, async (seg, idx) => {
      if (stopped) return;
      if (!(await fillSingleThreadItem(ctx, { seg, idx, allSegmentsText, results }))) stopped = true;
    });
    if (payload.scheduledAt) {
      if (segments.length === 1) {
        results.push(await applySchedule(ctx, payload.scheduledAt));
      } else {
        results.push(
          fieldMismatch(
            "schedule",
            "scheduled single post",
            `${segments.length}-post thread`,
            "X does not support scheduling multi-post threads",
          ),
        );
      }
    }
    return results;
  },
  uploadDoneExpr: `!/Uploading \\(\\d+%\\)/.test(document.body.innerText)`,
  publishButtonExpr: `document.querySelector('[data-testid="tweetButton"], [data-testid="tweetButtonInline"]') || [...document.querySelectorAll('[role=dialog] button')].filter((b) => !b.getAttribute('aria-label') && /^(Post|Schedule|发布)/.test(b.innerText.trim())).pop() || null`,
};
