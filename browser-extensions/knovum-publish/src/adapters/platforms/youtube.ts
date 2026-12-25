import type {
  AdapterAssetBlob,
  AdapterFillOutcome,
  AdapterPayload,
  AdapterProgressReporter,
  PlatformDomAdapter,
} from "../adapter-contract";
import { hasCdpBridge, invokeCdp } from "../cdp-bridge";
import { execRichContent } from "../dom-editors";
import { attachFilesToInputAsync, attachOptionalImages } from "../dom-media";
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

const SHADOW_OPTS = { shadow: true } as const;
const TAG_INPUT_SELECTORS = ["input[aria-label='标签']", "input[aria-label='Tags']"] as const;

function buildYoutubeDescription(payload: AdapterPayload): string {
  const tagsLine = payload.tags.length > 0 ? `\n\n${payload.tags.map((t) => `#${t}`).join(" ")}` : "";
  // YouTube Studio rejects angle brackets (< >) in video descriptions.
  const sanitized = `${payload.plainText.trim()}${tagsLine}`.replace(/</gu, "‹").replace(/>/gu, "›");
  return [...sanitized].slice(0, 5_000).join("").trim();
}

async function fillStudioTags(doc: Document, tags: readonly string[], filled: string[]): Promise<void> {
  if (tags.length === 0) return;
  let tagInput = queryFirst<HTMLInputElement>(doc, TAG_INPUT_SELECTORS, SHADOW_OPTS);
  if (!tagInput) {
    const showMore = queryFirst<HTMLElement>(doc, ["#toggle-button"], SHADOW_OPTS);
    if (showMore) {
      await trustedClick(showMore);
      tagInput = await waitForAnySelector<HTMLInputElement>(doc, TAG_INPUT_SELECTORS, 4_000, SHADOW_OPTS);
    }
  }
  if (!tagInput) return;
  tagInput.focus();
  let added = 0;
  for (const rawTag of tags.slice(0, 15)) {
    const clean = rawTag.replace(/^#+/u, "").replace(/[<>]/gu, "").trim();
    if (!clean) continue;
    if (hasCdpBridge()) {
      await invokeCdp({ kind: "insertText", text: clean });
      await sleep(100);
      await invokeCdp({ kind: "pressKey", key: "Enter" });
      await sleep(150);
    } else {
      setControlledInputValue(tagInput, clean);
      tagInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
    }
    added += 1;
  }
  if (added > 0) filled.push("tags");
}

async function fillStudioVideoUpload(ctx: {
  doc: Document;
  payload: AdapterPayload;
  video: AdapterAssetBlob;
  images: readonly AdapterAssetBlob[];
  report: AdapterProgressReporter;
}): Promise<AdapterFillOutcome> {
  const filled: string[] = [];
  const missing: string[] = [];
  const { doc, payload } = ctx;

  if (
    !queryFirst(
      doc,
      ["ytcp-uploads-file-picker input[type='file']", "ytcp-uploads-dialog input[name='Filedata']"],
      SHADOW_OPTS,
    )
  ) {
    await ctx.report("opening_browser", "Opening YouTube Studio upload dialog…");
    const trigger = await waitForAnySelector<HTMLElement>(
      doc,
      ["ytcp-icon-button[aria-label='上传视频']", "ytcp-icon-button[aria-label='Upload videos']", "#upload-icon", "#create-icon"],
      8_000,
      SHADOW_OPTS,
    );
    if (trigger) {
      await trustedClick(trigger);
      await sleep(350);
    }
  }

  const fileInput = await waitForAnySelector<HTMLInputElement>(
    doc,
    ["ytcp-uploads-file-picker input[type='file'][name='Filedata']", "ytcp-uploads-dialog input[type='file'][name='Filedata']", "ytcp-uploads-dialog input[type='file']"],
    10_000,
    SHADOW_OPTS,
  );
  if (!fileInput) {
    return buildAdapterOutcome(filled, ["video"], "YouTube");
  }

  await ctx.report("uploading_assets", `Uploading video ${ctx.video.fileName} to YouTube Studio…`);
  await attachFilesToInputAsync(fileInput, [ctx.video]);
  filled.push("video");

  await ctx.report("filling_content", "Filling YouTube video title, description, tags, and thumbnail…");
  const titleBox = await waitForAnySelector<HTMLElement>(
    doc,
    ["#title-textarea #textbox[contenteditable='true']", "ytcp-video-title #textbox[contenteditable='true']"],
    12_000,
    SHADOW_OPTS,
  );
  if (payload.title) {
    const safeTitle = [...payload.title.replace(/[<>]/gu, "")].slice(0, 100).join("");
    const ok = titleBox ? await execRichContent(doc, titleBox, "", safeTitle) : false;
    recordFillResult(ok, "title", filled, missing);
  }

  const descBox = await waitForAnySelector<HTMLElement>(
    doc,
    ["#description-textarea #textbox[contenteditable='true']", "ytcp-video-description #textbox[contenteditable='true']"],
    8_000,
    SHADOW_OPTS,
  );
  const descText = buildYoutubeDescription(payload);
  if (descText) {
    const ok = descBox ? await execRichContent(doc, descBox, "", descText) : false;
    recordFillResult(ok, "description", filled, missing);
  }

  await attachOptionalImages({
    doc,
    selectors: ["ytcp-uploads-dialog input#file-loader[type='file']", "input#file-loader[type='file'][accept*='image']"],
    assets: ctx.images,
    maxCount: 1,
    fieldName: "thumbnail",
    filled,
    onUploading: async () => { await ctx.report("uploading_assets", "Attaching custom thumbnail in YouTube Studio…"); },
  });

  await fillStudioTags(doc, payload.tags, filled);

  highlightButtonBySelectorOrText(
    doc,
    ["ytcp-uploads-dialog #done-button", "ytcp-uploads-dialog #next-button"],
    [],
    SHADOW_OPTS,
  );
  return buildAdapterOutcome(filled, missing, "YouTube");
}

async function fillCommunityPost(ctx: {
  doc: Document;
  payload: AdapterPayload;
  images: readonly AdapterAssetBlob[];
  report: AdapterProgressReporter;
}): Promise<AdapterFillOutcome> {
  const filled: string[] = [];
  const missing: string[] = [];
  const { doc, payload } = ctx;
  await ctx.report("filling_content", "Filling YouTube community post…");

  const placeholder = queryFirst<HTMLElement>(
    doc,
    ["ytd-backstage-post-dialog-renderer #commentbox-placeholder", "#commentbox-placeholder"],
    SHADOW_OPTS,
  );
  if (placeholder) {
    await trustedClick(placeholder);
    await sleep(250);
  }

  const editor = await waitForAnySelector<HTMLElement>(
    doc,
    [
      "ytd-backstage-post-dialog-renderer #contenteditable-root[contenteditable='true']",
      "#contenteditable-root[contenteditable='true']",
      "ytcp-post-creation #textbox[contenteditable='true']",
      "[role='textbox'][contenteditable='true']",
    ],
    10_000,
    SHADOW_OPTS,
  );
  const text = buildYoutubeDescription({
    ...payload,
    plainText: payload.title ? `${payload.title}\n\n${payload.plainText}` : payload.plainText,
  });
  const ok = editor ? await execRichContent(doc, editor, "", text) : false;
  recordFillResult(ok, "body", filled, missing);

  if (ctx.images.length > 0) {
    let imgInput = queryFirst<HTMLInputElement>(doc, ["input[type='file'][accept*='image']"], SHADOW_OPTS);
    if (!imgInput) {
      const addImgBtn = queryFirst<HTMLElement>(
        doc,
        ["button[aria-label='添加图片']", "button[aria-label='Add image']"],
        SHADOW_OPTS,
      );
      if (addImgBtn) {
        await trustedClick(addImgBtn);
        await sleep(250);
      }
      imgInput = await waitForAnySelector<HTMLInputElement>(
        doc,
        ["input[type='file'][accept*='image']"],
        5_000,
        SHADOW_OPTS,
      );
    }
    if (imgInput) {
      await ctx.report("uploading_assets", "Attaching image to YouTube community post…");
      await attachFilesToInputAsync(imgInput, [ctx.images[0]!]);
      filled.push("images");
    }
  }

  highlightButtonBySelectorOrText(
    doc,
    ["#submit-button button", "button[aria-label='发布']", "button[aria-label='Post']"],
    ["发布", "Post"],
    SHADOW_OPTS,
  );
  return buildAdapterOutcome(filled, missing, "YouTube");
}

export const youtubeAdapter: PlatformDomAdapter = {
  platformId: "youtube",
  displayName: "YouTube",
  loginUrlHints: ["accounts.google.com"],
  loginSelectors: ["input[type='email']", "form[action*='signin']"],
  publishButtonSelectors: ["ytcp-uploads-dialog #done-button", "ytcp-uploads-dialog #next-button", "button[aria-label='发布']", "button[aria-label='Post']"],
  resolveNextNavigationUrl(_doc, url, job) {
    const hasVideo = job.assets.some((a) => a.mimeType.startsWith("video/"));
    if (!hasVideo && url.includes("studio.youtube.com")) {
      return "https://www.youtube.com/my_community";
    }
    return null;
  },
  async fill(doc, payload, assets, report) {
    const video = assets.find((a) => a.mimeType.startsWith("video/"));
    const images = assets.filter((a) => a.mimeType.startsWith("image/"));
    if (video) {
      return fillStudioVideoUpload({ doc, payload, video, images, report });
    }
    return fillCommunityPost({ doc, payload, images, report });
  },
};
