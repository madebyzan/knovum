import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMissing,
  fieldOk,
  type PlatformAdapter,
  resolveCoverImageAsset,
} from "../../composer/adapter-contract";
import { byText, qAny } from "../../composer/dom-expr";
import { fillControlledField } from "../../composer/editor-strategies";
import { fillMarkdownWithCdnImages } from "../../composer/markdown-image-upload";
import { primaryModalField } from "../../composer/publish-primitives";
import { pickDropdownOptionTags } from "../../composer/topic-autocomplete";
import { sleep } from "../../drivers/driver-contract";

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

function fillJuejinTags(ctx: AdapterRunContext, rawTags: readonly string[]): Promise<FieldDiagnostic | null> {
  return pickDropdownOptionTags(ctx, {
    rawTags,
    maxTags: 5,
    triggerExpr: PANEL_TAG_SELECT,
    inputExpr: PANEL_TAG_INPUT,
    optionSelector: ".byte-select-option, .tag-option, .byte-select-dropdown li",
    excludeOptionClasses: ["byte-select-option--disabled", "byte-select-option--selected"],
    triggerDelayMs: 220,
    emptyMessage: "No matching Juejin taxonomy tag found",
  });
}

async function fillJuejinPublishPanel(ctx: AdapterRunContext): Promise<FieldDiagnostic[]> {
  const { payload } = ctx.job;
  const cover = resolveCoverImageAsset(ctx.job);
  const digest = (payload.digest || "").trim();
  if (!cover && !digest && payload.tags.length === 0) return [];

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
  const tagDiag = await fillJuejinTags(ctx, payload.tags);
  if (tagDiag) results.push(tagDiag);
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
