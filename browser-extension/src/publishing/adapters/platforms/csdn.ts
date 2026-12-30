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
import { byText, qAny } from "../../composer/dom-expr";
import { fillControlledField } from "../../composer/editor-strategies";
import { fillMarkdownWithCdnImages } from "../../composer/markdown-image-upload";
import { primaryModalField } from "../../composer/publish-primitives";
import { runSequential, sleep } from "../../drivers/driver-contract";

const TITLE_DISPLAY = qAny([".article-bar__title-display", ".article-bar__input-box"]);
const TITLE_INPUT = qAny([
  ".article-bar__title--input",
  ".article-bar__title input",
  'input[placeholder*="文章标题"]',
]);
const EDITOR = qAny([
  "pre.editor__inner[contenteditable='true']",
  ".editor__inner[contenteditable='true']",
  ".CodeMirror",
  "pre.editor__inner",
]);
const OPEN_PUBLISH_BTN = qAny(["button.btn-publish", ".article-bar__user-box button"]);
const PUBLISH_MODAL = qAny([".modal__inner-2", ".modal__content", ".publish-modal"]);
const MODAL_TAG_TRIGGER = `(${qAny([".modal__inner-2 button.tag__btn-tag", "button.tag__btn-tag"])} || ${byText("添加文章标签")})`;
const MODAL_TAG_INPUT = qAny([
  '.mark_selection_box input[placeholder*="搜索"]',
  '.mark_selection_box input[type="text"]',
  '.modal__inner-2 input[placeholder*="标签"]',
  '.el-popover input[placeholder*="搜索"]',
]);
const MODAL_COVER_INPUT = qAny([
  '.modal__inner-2 input[type="file"][accept*="image"]',
  '.modal__inner-2 input[type="file"]',
  '.cover-img-box input[type="file"]',
]);
const MODAL_DIGEST = qAny([
  ".modal__inner-2 .desc-box textarea",
  '.modal__inner-2 textarea[placeholder*="摘要"]',
  ".modal__inner-2 textarea",
]);
const CONFIRM_PUBLISH_BTN = qAny([
  ".modal__button-bar button.btn-b-red",
  ".modal__inner-2 button.btn-b-red",
  "button.btn-publish",
]);

const MODAL_NEUTRAL_HEADER = qAny([".modal__inner-2 h3", ".modal__inner-2 .modal__title", ".modal__inner-2"]);
const MODAL_TAG_CHIPS = `[...document.querySelectorAll('.modal__inner-2 .el-tag, .modal__inner-2 .mark_selection_title_el_tag, .modal__inner-2 [class*="tag-item"]')].map((e) => (e.textContent || "").trim()).filter(Boolean)`;

async function fillCsdnTags(ctx: AdapterRunContext, rawTags: readonly string[]): Promise<FieldDiagnostic> {
  const tags = normalizeUniqueTags(rawTags, 7);
  if (tags.length === 0) return { field: "tags", status: "skipped" };

  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${MODAL_TAG_INPUT})`))) {
    await ctx.driver.click(ctx.tabId, MODAL_TAG_TRIGGER);
    await sleep(300);
  }
  const hasInput = await ctx.driver.waitFor(ctx.tabId, `!!(${MODAL_TAG_INPUT})`, { timeoutMs: 4_000 });
  if (!hasInput) return fieldMissing("tags", "CSDN tag input did not open");

  const beforeChips = await ctx.driver.evaluate<string[]>(ctx.tabId, MODAL_TAG_CHIPS);
  const beforeCount = Array.isArray(beforeChips) ? beforeChips.length : 0;
  let typed = 0;
  await runSequential(tags, async (tag) => {
    const focused = await ctx.driver.evaluate<boolean>(
      ctx.tabId,
      `(() => { const el = ${MODAL_TAG_INPUT}; if (!el) return false; el.focus(); el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
    );
    if (!focused) return;
    await ctx.driver.insertText(ctx.tabId, tag);
    await sleep(260);
    await ctx.driver.pressKey(ctx.tabId, "Enter");
    await sleep(260);
    typed += 1;
  });
  await ctx.driver.click(ctx.tabId, MODAL_NEUTRAL_HEADER).catch(() => undefined);
  await sleep(180);
  if (typed === 0) return fieldMissing("tags", "CSDN tag input lost focus");

  const afterChips = await ctx.driver.evaluate<string[]>(ctx.tabId, MODAL_TAG_CHIPS);
  const afterCount = Array.isArray(afterChips) ? afterChips.length : 0;
  const accepted = Math.max(0, afterCount - beforeCount);
  return accepted > 0
    ? fieldOk("tags", `${accepted}/${tags.length}`)
    : fieldMismatch("tags", `${tags.length} tags`, "0 accepted", "CSDN did not render accepted tag chips");
}

async function uploadCsdnCover(ctx: AdapterRunContext, localPath: string, fileName: string) {
  let hasInput = await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${MODAL_COVER_INPUT})`);
  if (!hasInput) {
    await ctx.driver.click(ctx.tabId, byText("单图"));
    await sleep(350);
    hasInput = Boolean(
      await ctx.driver.waitFor<boolean>(ctx.tabId, `!!(${MODAL_COVER_INPUT})`, { timeoutMs: 4_000 }),
    );
  }
  if (!hasInput) return fieldMissing("cover", "CSDN cover upload input not found");
  await ctx.driver.setFiles(ctx.tabId, MODAL_COVER_INPUT, [localPath]);
  await sleep(800);
  return fieldOk("cover", fileName);
}

async function fillCsdnPublishModal(ctx: AdapterRunContext): Promise<FieldDiagnostic[]> {
  const { payload } = ctx.job;
  const cover = resolveCoverImageAsset(ctx.job);
  const digest = (payload.digest || "").trim();
  const hasTags = payload.tags.length > 0;
  if (!cover && !digest && !hasTags) return [];

  await ctx.driver.click(ctx.tabId, OPEN_PUBLISH_BTN);
  const opened = await ctx.driver.waitFor(ctx.tabId, `!!(${PUBLISH_MODAL})`, { timeoutMs: 6_000 });
  if (!opened) {
    return [fieldMissing(primaryModalField(digest, cover), "CSDN publish modal did not open")];
  }
  await sleep(350);

  const results: FieldDiagnostic[] = [];
  if (hasTags) results.push(await fillCsdnTags(ctx, payload.tags));
  if (cover?.localPath) results.push(await uploadCsdnCover(ctx, cover.localPath, cover.fileName));
  if (digest) {
    results.push(
      await fillControlledField(ctx, {
        field: "digest",
        elemExpr: MODAL_DIGEST,
        value: digest,
        maxLength: 256,
        preferSetter: true,
      }),
    );
  }
  return results;
}

export const csdnAdapter: PlatformAdapter = {
  id: "csdn",
  displayName: "CSDN",
  composeUrl: () => "https://editor.csdn.net/md/",
  loginCheck: {
    urlPatterns: [/passport\.csdn\.net/iu],
    domExpr: `!!document.querySelector('.login-box, .main-login')`,
  },
  readyExpr: () => `!!(${EDITOR})`,
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;

    // CSDN keeps the title input at 0x0 behind `.article-bar__title-display` until clicked.
    if (await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${TITLE_DISPLAY})`)) {
      await ctx.driver.click(ctx.tabId, TITLE_DISPLAY);
      await sleep(180);
    }
    results.push(
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE_INPUT,
        value: payload.title,
        maxLength: 100,
      }),
    );
    results.push(
      ...(await fillMarkdownWithCdnImages(ctx, {
        editorExpr: EDITOR,
        markdown: payload.bodyMarkdown,
        platformLabel: "CSDN",
      })),
    );
    results.push(...(await fillCsdnPublishModal(ctx)));
    return results;
  },
  publishButtonExpr: CONFIRM_PUBLISH_BTN,
};
