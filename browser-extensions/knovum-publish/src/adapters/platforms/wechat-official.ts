import { type FieldDiagnostic, fieldOk, type PlatformAdapterV2 } from "../../engine/adapter-contract";
import { qAny } from "../../engine/dom-expr";
import { fillControlledField, fillProseText, fillRichHtml } from "../../engine/editor-strategies";
import { resolveInlineImagesToCdn } from "../../engine/image-cdn-upload";

const TITLE_PM = qAny([".title-editor__input .ProseMirror[contenteditable='true']"]);
const TITLE_INPUT = qAny(["#title", 'input[placeholder*="标题"]']);
const DIGEST = qAny(["#js_description", 'textarea[name="digest"]', 'textarea[placeholder*="摘要"]']);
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

export const wechatOfficialAdapter: PlatformAdapterV2 = {
  id: "wechat_official",
  displayName: "WeChat Official Account",
  composeUrl: () => "https://mp.weixin.qq.com/",
  loginCheck: {
    urlPatterns: [/\/cgi-bin\/loginpage/iu, /\/cgi-bin\/bizlogin/iu],
    domExpr: `!!document.querySelector('.login_frame, .login__type__container__scan, form[name="login"], .weui-desktop-account__login')`,
  },
  async resolveRedirect(_ctx, currentUrl) {
    if (!currentUrl.includes("mp.weixin.qq.com") || currentUrl.includes("appmsg_edit")) return null;
    const token = /[?&]token=([^&]+)/u.exec(currentUrl)?.[1];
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
            text: [...payload.title].slice(0, 64).join(""),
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

    const cdn = await resolveInlineImagesToCdn(ctx, "wechat_official", payload.bodyHtml);
    results.push(
      await fillRichHtml(ctx, {
        field: "body",
        elemExpr: BODY,
        html: cdn.html,
        plainText: payload.plainText,
      }),
    );

    const cover = ctx.job.assets.find((a) => a.mimeType.startsWith("image/") && a.localPath);
    if (cover) {
      const coverInput = qAny(['input[type="file"][accept*="image"]', 'input[type="file"]']);
      if (await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${coverInput})`)) {
        await ctx.driver.setFiles(ctx.tabId, coverInput, [cover.localPath]);
        results.push(fieldOk("cover", cover.fileName));
      }
    }
    return results;
  },
  publishButtonExpr: qAny(["button.mass_send", "#js_send button", "#js_submit button"]),
};
