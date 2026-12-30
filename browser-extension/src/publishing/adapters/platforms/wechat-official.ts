import type { FieldDiagnostic, PlatformAdapter } from "../../composer/adapter-contract";
import { extractWechatToken, qAny } from "../../composer/dom-expr";
import { fillControlledField, fillProseText, sliceCodePoints } from "../../composer/editor-strategies";
import { fillRichBodyWithCdnImages, uploadCoverAsset } from "../../composer/image-cdn-upload";

const TITLE_PM = qAny([".title-editor__input .ProseMirror[contenteditable='true']"]);
const TITLE_INPUT = qAny(["#title", 'input[placeholder*="标题"]']);
const DIGEST = qAny(["#js_description", 'textarea[name="digest"]', 'textarea[placeholder*="摘要"]']);
const COVER_INPUT = qAny(['input[type="file"][accept*="image"]', 'input[type="file"]']);
const BODY = `(() => {
  const selectors = [
    "#edui1_iframeholder .ProseMirror[contenteditable='true']",
    ".edui-editor-iframeholder .ProseMirror[contenteditable='true']",
    ".js_pmEditorArea .ProseMirror[contenteditable='true']",
    ".edui-editor .ProseMirror[contenteditable='true']",
    "#edui1_iframeholder iframe",
    "iframe#ueditor_0",
    ".edui-body-container[contenteditable='true']",
  ];
  for (const s of selectors) {
    const el = document.querySelector(s);
    if (el) return el;
  }
  return [...document.querySelectorAll('.ProseMirror[contenteditable="true"]')].find(
    (el) => !el.closest('.title-editor__input'),
  ) || null;
})()`;

export const wechatOfficialAdapter: PlatformAdapter = {
  id: "wechat_official",
  displayName: "WeChat Official Account",
  composeUrl: () => "https://mp.weixin.qq.com/",
  loginCheck: {
    urlPatterns: [/\/cgi-bin\/loginpage/iu, /\/cgi-bin\/bizlogin/iu],
    domExpr: `!!document.querySelector('.login_frame, .login__type__container__scan, form[name="login"], .weui-desktop-account__login')`,
  },
  async resolveRedirect(_ctx, currentUrl) {
    if (!currentUrl.includes("mp.weixin.qq.com") || currentUrl.includes("appmsg_edit")) return null;
    const token = extractWechatToken(currentUrl);
    if (!token) return null;
    return `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77&token=${encodeURIComponent(token)}&lang=zh_CN`;
  },
  readyExpr: () => `!!(${BODY})`,
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;

    if (payload.title) {
      const hasPmTitle = await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${TITLE_PM})`);
      if (hasPmTitle) {
        results.push(
          await fillProseText(ctx, {
            field: "title",
            elemExpr: TITLE_PM,
            text: sliceCodePoints(payload.title, 64),
            clearFirst: true,
          }),
        );
      } else {
        results.push(
          await fillControlledField(ctx, {
            field: "title",
            elemExpr: TITLE_INPUT,
            value: payload.title,
            maxLength: 64,
          }),
        );
      }
    }

    if (payload.digest) {
      results.push(
        await fillControlledField(ctx, {
          field: "digest",
          elemExpr: DIGEST,
          value: payload.digest,
          maxLength: 120,
          preferSetter: true,
        }),
      );
    }

    results.push(
      ...(await fillRichBodyWithCdnImages(ctx, {
        platform: "wechat_official",
        platformLabel: "WeChat Official Account",
        bodyExpr: BODY,
      })),
    );
    const coverDiag = await uploadCoverAsset(ctx, COVER_INPUT, "WeChat Official Account");
    if (coverDiag) results.push(coverDiag);
    return results;
  },
  publishButtonExpr: qAny(["button.mass_send", "#js_send button", "#js_submit button"]),
};
