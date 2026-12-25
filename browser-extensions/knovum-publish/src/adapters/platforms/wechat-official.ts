import type { PlatformDomAdapter } from "../adapter-contract";
import { execRichContent } from "../dom-editors";
import { fillRichHtmlWithInlineImages, resolveInlineHtmlImages } from "../dom-image-upload";
import { attachOptionalImages } from "../dom-media";
import {
  buildAdapterOutcome,
  highlightPublishButton,
  queryFirst,
  recordFillResult,
  setControlledInputValue,
  unwrapSectionContainer,
  waitForAnySelector,
} from "../dom-primitives";

function resolveBodyElement(doc: Document, el: HTMLElement): { targetDoc: Document; targetEl: HTMLElement } {
  if (el instanceof HTMLIFrameElement && el.contentDocument?.body) {
    return { targetDoc: el.contentDocument, targetEl: el.contentDocument.body };
  }
  return { targetDoc: doc, targetEl: el };
}

export const wechatOfficialAdapter: PlatformDomAdapter = {
  platformId: "wechat_official",
  displayName: "WeChat Official Account",
  loginUrlHints: ["/cgi-bin/loginpage", "/cgi-bin/bizlogin"],
  loginSelectors: [
    ".login_frame",
    ".login__type__container__scan",
    "form[name='login']",
    ".weui-desktop-account__login",
  ],
  publishButtonSelectors: ["button.mass_send", "#js_send button", "#js_submit button"],
  resolveNextNavigationUrl(_doc, url) {
    if (!url.includes("mp.weixin.qq.com") || url.includes("appmsg_edit")) return null;
    const match = /[?&]token=([^&]+)/u.exec(url);
    if (!match?.[1]) return null;
    return `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77&token=${encodeURIComponent(match[1])}&lang=zh_CN`;
  },
  async fill(doc, payload, assets, report) {
    const filled: string[] = [];
    const missing: string[] = [];
    await report("filling_content", "Filling WeChat article title, digest, and rich HTML…");

    // WeChat's new editor overlays a ProseMirror input inside `.title-editor__input` on top of `#title`.
    if (payload.title) {
      const titlePm = await waitForAnySelector<HTMLElement>(
        doc,
        [".title-editor__input .ProseMirror[contenteditable='true']", "#title"],
        10_000,
      );
      const truncatedTitle = [...payload.title].slice(0, 64).join("");
      let titleOk = false;
      if (titlePm instanceof HTMLInputElement || titlePm instanceof HTMLTextAreaElement) {
        titleOk = setControlledInputValue(titlePm, truncatedTitle);
      } else if (titlePm) {
        titleOk = await execRichContent(doc, titlePm, "", truncatedTitle);
      }
      recordFillResult(titleOk, "title", filled, missing);
    }

    const digestEl = queryFirst<HTMLTextAreaElement>(doc, [
      "#js_description",
      "textarea[name='digest']",
      "textarea[placeholder*='摘要']",
    ]);
    if (digestEl && payload.digest) {
      setControlledInputValue(digestEl, payload.digest);
      filled.push("digest");
    }

    // Scope strictly inside `#edui1_iframeholder` / `.edui-editor-iframeholder` so it never targets the title ProseMirror.
    const bodyEl = await waitForAnySelector<HTMLElement>(
      doc,
      [
        "#edui1_iframeholder .ProseMirror[contenteditable='true']",
        ".edui-editor-iframeholder .ProseMirror[contenteditable='true']",
        "#edui1_iframeholder iframe",
        "iframe#ueditor_0",
        ".edui-body-container[contenteditable='true']",
      ],
      10_000,
    );
    const bodyOk = bodyEl
      ? await (async () => {
          const { targetDoc, targetEl } = resolveBodyElement(doc, bodyEl);
          const cleanHtml = unwrapSectionContainer(payload.bodyHtml);
          const resolved = await resolveInlineHtmlImages({
            platformId: "wechat_official",
            doc,
            bodyHtml: cleanHtml,
            assets,
            report,
          });
          return fillRichHtmlWithInlineImages({
            doc: targetDoc,
            el: targetEl,
            bodyHtml: resolved.html,
            plainText: payload.plainText,
            assets,
            unresolvedCount: resolved.unresolvedCount,
            pasteFull: execRichContent,
          });
        })()
      : false;
    recordFillResult(bodyOk, "body", filled, missing);

    const images = assets.filter((a) => a.mimeType.startsWith("image/"));
    await attachOptionalImages({
      doc,
      selectors: ["input[type='file'][accept*='image']", "input[type='file']"],
      assets: images,
      maxCount: 1,
      fieldName: "cover",
      filled,
      onUploading: async () => {
        await report("uploading_assets", "Attaching cover image…");
      },
    });

    highlightPublishButton(doc, this.publishButtonSelectors);
    return buildAdapterOutcome(filled, missing, this.displayName);
  },
};
