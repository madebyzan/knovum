import { repeatUntil, runSequential, sleep } from "../../drivers/driver-contract";
import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
  normalizeUniqueTags,
  type PlatformAdapter,
  resolveCoverImageAsset,
} from "../../engine/adapter-contract";
import { byText } from "../../engine/dom-expr";
import { fillControlledField, fillProseText, sliceCodePoints } from "../../engine/editor-strategies";
import { pad2, toBeijingTime } from "../../engine/schedule-time";

// WeChat Channels mounts its entire creator form inside a `wujie-app` Shadow DOM.
const ROOT = `document.querySelector('wujie-app')?.shadowRoot`;
const VIDEO_INPUT = `${ROOT}?.querySelector('input[type=file][accept^=video]') || null`;
const SHORT_TITLE = `${ROOT}?.querySelector('input[placeholder="填写短标题有机会获得更多流量"]') || null`;
const EDITOR = `${ROOT}?.querySelector('.input-editor') || null`;
const IMG_INPUT = `[...(${ROOT}?.querySelectorAll('input[type=file]') || [])].find((i) => /image/.test(i.accept)) || null`;

async function applySchedule(ctx: AdapterRunContext, epochMs: number): Promise<FieldDiagnostic> {
  const s = toBeijingTime(epochMs);
  const w = `${ROOT}?.querySelector('.post-time-wrap')`;
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const l = [...(${w}?.querySelectorAll('label') || [])].find((x) => x.textContent.trim() === '定时'); if (l) l.click(); return true; })()`,
  );
  const dateInput = `${w}?.querySelector('input[placeholder="请选择发表时间"]')`;
  if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${dateInput})`, { timeoutMs: 5_000 }))) {
    return fieldMissing("schedule", "Channels schedule input not found");
  }
  await ctx.driver.evaluate(ctx.tabId, `(${dateInput})?.focus()`);
  await ctx.driver.fireMouseSeq(ctx.tabId, dateInput);
  await sleep(500);
  const wantMonth = `${s.y}年${s.m}月`;
  await repeatUntil(3, async () => {
    const title = await ctx.driver.evaluate<string>(
      ctx.tabId,
      `[...(${w}?.querySelectorAll('.weui-desktop-picker__panel__label') || [])].map((e) => e.textContent.trim()).join('')`,
    );
    if (title === wantMonth) return true;
    await ctx.driver.fireMouseSeq(
      ctx.tabId,
      `${w}?.querySelector('.weui-desktop-picker__panel__hd .weui-desktop-btn__icon__right')`,
    );
    await sleep(350);
    return false;
  });
  await ctx.driver.fireMouseSeq(
    ctx.tabId,
    `[...(${w}?.querySelectorAll('.weui-desktop-picker__table a') || [])].find((a) => a.textContent.trim() === '${s.d}' && !/faded|disabled/.test(a.className)) || null`,
  );
  await sleep(450);
  await ctx.driver.fireMouseSeq(ctx.tabId, `${w}?.querySelector('input[placeholder="请选择时间"]')`);
  await sleep(450);
  const pick = (cls: string, val: number) =>
    `[...(${w}?.querySelectorAll('.weui-desktop-picker__time__${cls} li') || [])].find((l) => l.textContent.trim() === '${pad2(val)}') || null`;
  await ctx.driver.fireMouseSeq(ctx.tabId, pick("hour", s.hh));
  await sleep(300);
  await ctx.driver.fireMouseSeq(ctx.tabId, pick("minute", s.mm));
  await sleep(400);
  await ctx.driver.fireMouseSeq(ctx.tabId, `${w}?.querySelector('.label')`);
  await sleep(300);
  const got = await ctx.driver.evaluate<string>(
    ctx.tabId,
    `(${w}?.querySelector('input[type=text]')?.value || '').trim()`,
  );
  return got === s.text ? fieldOk("schedule", got) : fieldMismatch("schedule", s.text, got || "unset");
}

export const wechatChannelsAdapter: PlatformAdapter = {
  id: "wechat_channels",
  displayName: "WeChat Channels",
  composeUrl: () => "https://channels.weixin.qq.com/platform/post/create",
  loginCheck: {
    urlPatterns: [/\/login/iu],
    domExpr: `/扫码登录/.test(document.body.innerText)`,
  },
  readyExpr: () => `!!(${VIDEO_INPUT})`,
  async uploadInitialMedia(ctx) {
    const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
    if (!video?.localPath) return [fieldMissing("video", "WeChat Channels requires a local video file")];
    await ctx.driver.setFiles(ctx.tabId, VIDEO_INPUT, [video.localPath]);
    const formReady = await ctx.driver.waitFor(ctx.tabId, `!!(${SHORT_TITLE}) && !!(${EDITOR})`, {
      timeoutMs: 30_000,
    });
    if (!formReady) return [fieldMissing("video", "Channels form did not appear after upload")];
    await sleep(1_200);
    return [fieldOk("video", video.fileName)];
  },
  async fillFields(ctx) {
    const results: FieldDiagnostic[] = [];
    const { payload } = ctx.job;
    results.push(
      await fillControlledField(ctx, {
        field: "title",
        elemExpr: SHORT_TITLE,
        value: payload.title,
        maxLength: 16,
      }),
    );
    results.push(
      await fillProseText(ctx, {
        field: "body",
        elemExpr: EDITOR,
        text: sliceCodePoints(payload.plainText, 1_000),
      }),
    );

    if (payload.tags.length > 0) {
      await ctx.driver.pressKey(ctx.tabId, "Enter");
      const tags = normalizeUniqueTags(payload.tags, 8);
      await runSequential(tags, async (tag) => {
        await ctx.driver.insertText(ctx.tabId, `#${tag} `);
        await sleep(350);
      });
      const topicCount = await ctx.driver.evaluate<number>(
        ctx.tabId,
        `(${EDITOR})?.querySelectorAll('.topic, [class*=topic]').length || 0`,
      );
      results.push(fieldOk("tags", `${topicCount} highlighted`));
    }

    if (payload.scheduledAt) {
      results.push(await applySchedule(ctx, payload.scheduledAt));
    }
    return results;
  },
  uploadDoneExpr: `!(${ROOT}?.textContent || '').includes('取消上传')`,
  async afterUpload(ctx) {
    const covers = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/") && Boolean(a.localPath));
    const primary = resolveCoverImageAsset(ctx.job);
    const vert = covers.find((a) => (a.height ?? 0) > (a.width ?? 0)) ?? primary;
    const horiz = covers.find((a) => (a.width ?? 0) > (a.height ?? 0));
    const results: FieldDiagnostic[] = [];

    const setCoverSlot = async (wrapSel: string, filePath: string, label: string) => {
      if (!(await ctx.driver.click(ctx.tabId, `${ROOT}?.querySelector('${wrapSel} .edit-btn')`))) {
        results.push(fieldMissing("cover", `${label} edit button not found`));
        return;
      }
      await sleep(1_200);
      await ctx.driver.click(ctx.tabId, byText("直接编辑", ROOT));
      if (!(await ctx.driver.waitFor(ctx.tabId, `!!(${IMG_INPUT})`, { timeoutMs: 15_000 }))) {
        results.push(fieldMissing("cover", `${label} dialog did not open`));
        return;
      }
      await sleep(700);
      await ctx.driver.setFiles(ctx.tabId, IMG_INPUT, [filePath]);
      await sleep(3_000);
      await ctx.driver.click(ctx.tabId, byText("确认", ROOT));
      await sleep(1_800);
      results.push(fieldOk("cover", label));
    };

    if (vert?.localPath) await setCoverSlot(".vertical-cover-wrap", vert.localPath, "3:4 vertical");
    if (horiz?.localPath) await setCoverSlot(".horizon-cover-wrap", horiz.localPath, "4:3 horizontal");
    return results;
  },
  publishButtonExpr: byText("发表", ROOT),
};
