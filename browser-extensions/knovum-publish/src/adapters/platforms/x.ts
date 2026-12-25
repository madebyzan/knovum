import type {
  AdapterAssetBlob,
  AdapterProgressReporter,
  AdapterThreadSegment,
  PlatformDomAdapter,
} from "../adapter-contract";
import { pasteRichContent } from "../dom-editors";
import { attachFilesToInputAsync } from "../dom-media";
import {
  buildAdapterOutcome,
  highlightButtonBySelectorOrText,
  queryFirst,
  recordFillResult,
  setControlledInputValue,
  sleep,
  trustedClick,
  waitForAnySelector,
} from "../dom-primitives";

function selectAssetsByIds(
  allAssets: readonly AdapterAssetBlob[],
  assetIds: readonly string[],
  limit: number,
): AdapterAssetBlob[] {
  if (assetIds.length === 0) return [];
  const wanted = new Set(assetIds);
  return allAssets.filter((a) => wanted.has(a.assetId)).slice(0, limit);
}

function resolveComposeScope(doc: Document): ParentNode {
  return doc.querySelector("[role='dialog']") ?? doc;
}

function findComposerEditorAt(doc: Document, idx: number): HTMLElement | null {
  const scope = resolveComposeScope(doc);
  // X's 2026-12 redesign removed data-testid and uses plain dialog textareas (localized placeholders).
  const textareas = scope.querySelectorAll<HTMLTextAreaElement>(
    "textarea[placeholder*='happening'], [role='dialog'] textarea, textarea",
  );
  if (textareas[idx]) return textareas[idx]!;
  return queryFirst<HTMLElement>(scope, [
    `[data-testid='tweetTextarea_${idx}'][contenteditable='true']`,
    `[data-testid='tweetTextarea_${idx}'] [contenteditable='true']`,
    `[data-testid='tweetTextarea_${idx}']`,
    ".public-DraftEditor-content[contenteditable='true']",
  ]);
}

function waitUntilXReady<T>(probe: () => T | null, timeoutMs: number): Promise<T | null> {
  const immediate = probe();
  if (immediate) return Promise.resolve(immediate);
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const tick = (): void => {
      const found = probe();
      if (found || Date.now() >= deadline) {
        resolve(found);
        return;
      }
      setTimeout(tick, 100);
    };
    setTimeout(tick, 100);
  });
}

async function openNextXThreadSlot(doc: Document, idx: number): Promise<boolean> {
  const addBtn = await waitUntilXReady(() => {
    const scope = resolveComposeScope(doc);
    const btn = queryFirst<HTMLButtonElement>(scope, [
      "button[aria-label='Add another post']",
      "button[aria-label='Add post']",
      "button[aria-label='添加另一条帖子']",
      "[data-testid='addButton']",
    ]);
    return btn && !btn.disabled ? btn : null;
  }, 5_000);
  if (!addBtn) return false;
  await trustedClick(addBtn);
  const nextEditor = await waitUntilXReady(() => findComposerEditorAt(doc, idx), 6_000);
  return nextEditor !== null;
}

async function attachXSegmentAssets(ctx: {
  doc: Document;
  seg: AdapterThreadSegment;
  idx: number;
  assets: readonly AdapterAssetBlob[];
  report: AdapterProgressReporter;
  filled: string[];
}): Promise<void> {
  const segAssets =
    ctx.seg.assetIds.length > 0
      ? selectAssetsByIds(ctx.assets, ctx.seg.assetIds, 4)
      : ctx.idx === 0
        ? ctx.assets.slice(0, 4)
        : [];
  if (segAssets.length === 0) return;
  const video = segAssets.find((a) => a.mimeType.startsWith("video/"));
  const chosen = video ? [video] : segAssets.slice(0, 4);
  const scope = resolveComposeScope(ctx.doc);
  const inputs = [
    ...scope.querySelectorAll<HTMLInputElement>(
      "input[type='file'][accept*='video'], input[data-testid='fileInput']",
    ),
  ];
  const fileInput = inputs[ctx.idx] ?? inputs.at(-1);
  if (!fileInput) return;
  await ctx.report("uploading_assets", `Attaching ${chosen.length} media file(s) to X post #${ctx.idx + 1}…`);
  await attachFilesToInputAsync(fileInput, chosen);
  ctx.filled.push(video ? `video_${ctx.idx + 1}` : `images_${ctx.idx + 1}`);
  await sleep(video ? 800 : 400);
}

async function fillXSegment(ctx: {
  doc: Document;
  seg: AdapterThreadSegment;
  idx: number;
  assets: readonly AdapterAssetBlob[];
  report: AdapterProgressReporter;
  filled: string[];
  missing: string[];
}): Promise<boolean> {
  if (ctx.idx > 0) {
    const opened = await openNextXThreadSlot(ctx.doc, ctx.idx);
    if (!opened) {
      ctx.missing.push(`thread_${ctx.idx + 1}`);
      return false;
    }
  } else {
    await waitForAnySelector<HTMLElement>(
      ctx.doc,
      [
        "[role='dialog'] textarea",
        "textarea[placeholder*='happening']",
        "[data-testid='tweetTextarea_0'][contenteditable='true']",
        "[data-testid='tweetTextarea_0']",
      ],
      10_000,
    );
  }
  const editor = findComposerEditorAt(ctx.doc, ctx.idx);
  const fieldName = ctx.idx === 0 ? "post" : `thread_${ctx.idx + 1}`;
  let ok = false;
  if (editor instanceof HTMLTextAreaElement) {
    ok = setControlledInputValue(editor, ctx.seg.text);
  } else if (editor) {
    ok = await pasteRichContent(ctx.doc, editor, "", ctx.seg.text);
  }
  recordFillResult(ok, fieldName, ctx.filled, ctx.missing);
  await attachXSegmentAssets(ctx);
  return true;
}

export const xAdapter: PlatformDomAdapter = {
  platformId: "x",
  displayName: "X",
  loginUrlHints: ["/i/flow/login", "/login"],
  loginSelectors: ["input[autocomplete='username']", "[data-testid='LoginForm_Login_Button']"],
  publishButtonSelectors: ["[data-testid='tweetButton']", "[data-testid='tweetButtonInline']"],
  async fill(doc, payload, assets, report) {
    const filled: string[] = [];
    const missing: string[] = [];
    const segments =
      payload.threadItems.length > 0
        ? payload.threadItems
        : [{ id: "single", text: payload.plainText, assetIds: payload.assetIds }];

    await report(
      "filling_content",
      `Filling X composer (${segments.length} post${segments.length > 1 ? "s" : ""})…`,
    );

    await segments.reduce<Promise<boolean>>(
      (chain, seg, idx) =>
        chain.then((ok) => (ok ? fillXSegment({ doc, seg, idx, assets, report, filled, missing }) : false)),
      Promise.resolve(true),
    );

    const labels = segments.length > 1 ? ["Post all", "全部发布", "Post", "发布"] : ["Post", "发布"];
    highlightButtonBySelectorOrText(doc, this.publishButtonSelectors, labels);
    return buildAdapterOutcome(filled, missing, this.displayName);
  },
};
