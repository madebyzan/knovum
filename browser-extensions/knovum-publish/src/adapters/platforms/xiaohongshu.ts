import type {
  AdapterAssetBlob,
  AdapterFillOutcome,
  AdapterProgressReporter,
  PlatformDomAdapter,
} from "../adapter-contract";
import { hasCdpBridge, invokeCdp } from "../cdp-bridge";
import { execRichContent } from "../dom-editors";
import { attachFilesToInputAsync } from "../dom-media";
import {
  buildAdapterOutcome,
  fillControlledTitleField,
  highlightPublishButton,
  queryFirst,
  recordFillResult,
  sleep,
  trustedClick,
  waitForAnySelector,
} from "../dom-primitives";

const XHS_TITLE_SELECTORS = [
  "input[placeholder*='填写标题']",
  ".d-text input",
  "input.d-text",
  "input[maxlength='20']",
] as const;

const XHS_BODY_SELECTORS = [
  ".tiptap.ProseMirror[contenteditable='true']",
  ".tiptap.ProseMirror",
  "#quillEditor .ql-editor",
  "#post-textarea",
  "[contenteditable='true'][data-placeholder*='正文']",
] as const;

async function switchCreatorTab(doc: Document, labelKeyword: string): Promise<boolean> {
  await waitForAnySelector(doc, [".creator-tab", "[role='tab']", ".tab-item", "span.title"], 8_000);
  const candidates = doc.querySelectorAll<HTMLElement>(
    ".creator-tab, [role='tab'], .tab-item, span.title, div.title",
  );
  for (let i = 0; i < candidates.length; i += 1) {
    const el = candidates[i]!;
    if ((el.textContent ?? "").trim() === labelKeyword || (el.textContent ?? "").includes(labelKeyword)) {
      const clickable = el.closest<HTMLElement>(".creator-tab, [role='tab'], .tab-item, button") ?? el;
      await trustedClick(clickable);
      return true;
    }
  }
  return false;
}

async function dismissGuidePopup(doc: Document): Promise<void> {
  const buttons = doc.querySelectorAll<HTMLElement>("button, [role='button']");
  for (let i = 0; i < buttons.length; i += 1) {
    const btn = buttons[i]!;
    if ((btn.textContent ?? "").trim() === "我知道了") {
      await trustedClick(btn);
      await sleep(200);
      return;
    }
  }
}

async function selectTopicChips(doc: Document, bodyEl: HTMLElement, tags: readonly string[]): Promise<void> {
  if (!hasCdpBridge() || tags.length === 0) return;
  bodyEl.focus();
  await invokeCdp({ kind: "pressKey", key: "Enter" });
  for (const rawTag of tags.slice(0, 8)) {
    const tag = rawTag.replace(/^#+/u, "").trim();
    if (!tag) continue;
    const hashTag = `#${tag}`;
    await invokeCdp({ kind: "insertText", text: hashTag });
    await sleep(900);
    const items = doc.querySelectorAll<HTMLElement>(".item, [class*='topic'] [class*='item']");
    let matched: HTMLElement | null = null;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]!;
      const firstLine = (item.innerText || item.textContent || "").split("\n")[0]?.trim() ?? "";
      if (firstLine === hashTag) {
        matched = item;
        break;
      }
    }
    if (matched) {
      await trustedClick(matched);
      await sleep(300);
    } else {
      await invokeCdp({ kind: "insertText", text: " " });
      await sleep(150);
    }
  }
}

async function uploadInitialMedia(ctx: {
  doc: Document;
  assets: readonly AdapterAssetBlob[];
  report: AdapterProgressReporter;
  filled: string[];
  missing: string[];
}): Promise<AdapterFillOutcome | null> {
  const videoAsset = ctx.assets.find((a) => a.mimeType.startsWith("video/"));
  const imageAssets = ctx.assets.filter((a) => a.mimeType.startsWith("image/"));
  if (!videoAsset && imageAssets.length === 0) {
    await switchCreatorTab(ctx.doc, "上传图文");
    return {
      status: "fallback_copied",
      filledFields: [],
      missingFields: ["images", "title", "body"],
      stepMessage:
        "Xiaohongshu requires at least 1 image or video before title/body fields appear; text copied to clipboard.",
    };
  }
  const mode = videoAsset
    ? {
        tab: "上传视频",
        acceptSel: "input[type='file'][accept*='mp4']",
        field: "video",
        chosen: [videoAsset],
        message: `Uploading video ${videoAsset.fileName} to Xiaohongshu…`,
      }
    : {
        tab: "上传图文",
        acceptSel: "input[type='file'][accept*='image']",
        field: "images",
        chosen: imageAssets.slice(0, 18),
        message: `Uploading ${Math.min(imageAssets.length, 18)} image(s) to Xiaohongshu…`,
      };
  await switchCreatorTab(ctx.doc, mode.tab);
  await sleep(250);
  const fileInput = await waitForAnySelector<HTMLInputElement>(
    ctx.doc,
    ["input.upload-input[type='file']", mode.acceptSel, "input[type='file']"],
    10_000,
  );
  if (!fileInput) {
    ctx.missing.push(mode.field);
    return null;
  }
  await ctx.report("uploading_assets", mode.message);
  await attachFilesToInputAsync(fileInput, mode.chosen);
  ctx.filled.push(mode.field);
  return null;
}

export const xiaohongshuAdapter: PlatformDomAdapter = {
  platformId: "xiaohongshu",
  displayName: "Xiaohongshu",
  loginUrlHints: ["/login"],
  loginSelectors: [".login-box-container", ".qrcode-img", "input[placeholder*='手机号']"],
  publishButtonSelectors: ["button.publishBtn", "button[class*='publish']", "button[class*='submit']"],
  async fill(doc, payload, assets, report) {
    const filled: string[] = [];
    const missing: string[] = [];
    const formAlreadyOpen = Boolean(
      queryFirst(doc, XHS_TITLE_SELECTORS) || queryFirst(doc, XHS_BODY_SELECTORS),
    );
    if (!formAlreadyOpen) {
      const blocked = await uploadInitialMedia({ doc, assets, report, filled, missing });
      if (blocked) return blocked;
    }

    await report("filling_content", "Filling Xiaohongshu title, body, and topics…");
    await fillControlledTitleField({
      doc,
      selectors: XHS_TITLE_SELECTORS,
      title: payload.title,
      maxLength: 20,
      filled,
      missing,
      timeoutMs: 12_000,
    });
    await dismissGuidePopup(doc);

    const bodyEl = await waitForAnySelector<HTMLElement>(doc, XHS_BODY_SELECTORS, 10_000);
    const useTopicDropdown = hasCdpBridge() && payload.tags.length > 0;
    const tagsSuffix =
      !useTopicDropdown && payload.tags.length > 0
        ? `\n${payload.tags.map((t) => `#${t}`).join(" ")}`
        : "";
    const fullText = `${payload.plainText.trim()}${tagsSuffix}`.trim();
    if (fullText) {
      const ok = bodyEl ? await execRichContent(doc, bodyEl, "", fullText) : false;
      recordFillResult(ok, "body", filled, missing);
      if (ok && bodyEl && useTopicDropdown) {
        await selectTopicChips(doc, bodyEl, payload.tags);
      }
    }

    highlightPublishButton(doc, this.publishButtonSelectors);
    return buildAdapterOutcome(filled, missing, this.displayName);
  },
};
