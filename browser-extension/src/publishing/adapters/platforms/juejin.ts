import { runSequential, sleep } from "../../drivers/driver-contract";
import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMissing,
  fieldOk,
  normalizeUniqueTags,
  type PlatformAdapter,
  resolveCoverImageAsset,
} from "../../engine/adapter-contract";
import { byText, qAny } from "../../engine/dom-expr";
import { fillControlledField } from "../../engine/editor-strategies";
import { fillMarkdownWithCdnImages } from "../../engine/markdown-image-upload";

const TITLE = qAny(["input.title-input", 'input[placeholder*="输入文章标题"]']);
const EDITOR = qAny([
  ".bytemd-editor .cm-content",
  ".bytemd-editor .CodeMirror",
  ".CodeMirror",
  ".bytemd-editor textarea",
]);
const OPEN_PUBLISH_BTN = `(${qAny([".publish-popup button.xitu-btn", "button.publish-btn", ".publish-popup button"])} || ${byText("发布")})`;
const PUBLISH_PANEL = qAny([".publish-popup .panel", ".panel.publish-panel"]);
const PANEL_COVER_INPUT = qAny([
  '.publish-popup .panel input[type="file"]',
  '.panel.publish-panel input[type="file"][accept*="image"]',
  '.panel input[type="file"][accept*="image"]',
]);
const PANEL_DIGEST = qAny([
  ".publish-popup .panel textarea",
  ".panel .summary-textarea textarea",
  ".panel textarea.byte-input__textarea",
]);
const PANEL_TAG_SELECT = qAny([
  ".publish-popup .panel .tag-input .byte-select",
  ".panel .tag-input .byte-select",
  ".publish-popup .panel .tag-input",
]);
const PANEL_TAG_INPUT = qAny([
  ".publish-popup .panel .tag-input input",
  '.panel input[placeholder*="搜索添加标签"]',
  ".panel .tag-input .byte-select__input",
]);
const CONFIRM_PUBLISH_BTN = `(${byText("确定并发布")} || ${OPEN_PUBLISH_BTN})`;

async function pickSingleJuejinTag(ctx: AdapterRunContext, tag: string): Promise<boolean> {
  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${PANEL_TAG_INPUT})`))) {
    await ctx.driver.click(ctx.tabId, PANEL_TAG_SELECT);
    await sleep(220);
  }
  const hasInput = await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${PANEL_TAG_INPUT})`);
  if (!hasInput) return false;
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const el = ${PANEL_TAG_INPUT}; if (!el) return false; el.focus(); el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
  );
  await ctx.driver.insertText(ctx.tabId, tag);
  await sleep(450);

  const pickedOption = await ctx.driver.evaluate<boolean>(
    ctx.tabId,
    `(() => {
      const want = ${JSON.stringify(tag.toLowerCase())};
      const opts = [...document.querySelectorAll('.byte-select-option, .tag-option, .byte-select-dropdown li')]
        .filter((el) => el.getClientRects().length > 0 && !el.classList.contains('byte-select-option--disabled') && !el.classList.contains('byte-select-option--selected'));
      if (opts.length === 0) return false;
      const exact = opts.find((el) => (el.textContent || "").trim().toLowerCase() === want);
      const partial = opts.find((el) => (el.textContent || "").trim().toLowerCase().includes(want));
      const chosen = exact || partial;
      if (!chosen) return false;
      chosen.click();
      return true;
    })()`,
  );
  await sleep(250);
  return Boolean(pickedOption);
}

async function fillJuejinTags(ctx: AdapterRunContext, rawTags: readonly string[]): Promise<FieldDiagnostic> {
  const tags = normalizeUniqueTags(rawTags, 5);
  if (tags.length === 0) return { field: "tags", status: "skipped" };

  let picked = 0;
  await runSequential(tags, async (tag) => {
    if (await pickSingleJuejinTag(ctx, tag)) picked += 1;
  });
  return picked > 0
    ? fieldOk("tags", `${picked}/${tags.length}`)
    : fieldMissing("tags", "No matching Juejin taxonomy tag found");
}

async function uploadJuejinCover(
  ctx: AdapterRunContext,
  cover: NonNullable<ReturnType<typeof resolveCoverImageAsset>>,
): Promise<FieldDiagnostic> {
  const hasCoverInput = await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${PANEL_COVER_INPUT})`);
  if (!hasCoverInput) return fieldMissing("cover", "Juejin cover upload input not found");
  await ctx.driver.setFiles(ctx.tabId, PANEL_COVER_INPUT, [cover.localPath]);
  await sleep(800);
  return fieldOk("cover", cover.fileName);
}

function primaryModalField(digest: string, cover: unknown): "digest" | "cover" | "tags" {
  return digest ? "digest" : cover ? "cover" : "tags";
}

async function fillJuejinPublishPanel(ctx: AdapterRunContext): Promise<FieldDiagnostic[]> {
  const { payload } = ctx.job;
  const cover = resolveCoverImageAsset(ctx.job);
  const digest = (payload.digest || "").trim();
  const hasTags = payload.tags.length > 0;
  if (!cover && !digest && !hasTags) return [];

  await ctx.driver.click(ctx.tabId, OPEN_PUBLISH_BTN);
  const panelOpen = await ctx.driver.waitFor(ctx.tabId, `!!(${PUBLISH_PANEL})`, { timeoutMs: 6_000 });
  if (!panelOpen) {
    return [fieldMissing(primaryModalField(digest, cover), "Juejin publish settings popover did not open")];
  }
  await sleep(350);

  const results: FieldDiagnostic[] = [];
  if (cover?.localPath) results.push(await uploadJuejinCover(ctx, cover));
  if (digest) {
    results.push(
      await fillControlledField(ctx, {
        field: "digest",
        elemExpr: PANEL_DIGEST,
        value: digest,
        maxLength: 100,
        preferSetter: true,
      }),
    );
  }
  if (hasTags) results.push(await fillJuejinTags(ctx, payload.tags));
  return results;
}

export const juejinAdapter: PlatformAdapter = {
  id: "juejin",
  displayName: "Juejin",
  composeUrl: () => "https://juejin.cn/editor/drafts/new?v=2",
  loginCheck: {
    urlPatterns: [/\/login/iu],
    domExpr: `!!document.querySelector('.auth-modal-box, .login-dialog')`,
  },
  readyExpr: () => `!!(${TITLE}) && !!(${EDITOR})`,
  async fillFields(ctx) {
    const { payload } = ctx.job;
    const results: FieldDiagnostic[] = [
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: TITLE,
        value: payload.title,
        maxLength: 80,
      }),
    ];
    results.push(
      ...(await fillMarkdownWithCdnImages(ctx, {
        editorExpr: EDITOR,
        markdown: payload.bodyMarkdown,
        platformLabel: "Juejin",
      })),
    );
    results.push(...(await fillJuejinPublishPanel(ctx)));
    return results;
  },
  publishButtonExpr: CONFIRM_PUBLISH_BTN,
};
