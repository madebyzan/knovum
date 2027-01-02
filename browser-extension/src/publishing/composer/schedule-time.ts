import { fromAbsolute, getLocalTimeZone, toCalendarDate, toTime } from "@internationalized/date";

import { sleep } from "../drivers/driver-contract";
import { type AdapterRunContext, type FieldDiagnostic, fieldMismatch, fieldOk } from "./adapter-contract";

export interface ScheduleTimeParts {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  ymd: string;
  hm: string;
  text: string;
}

export const pad2 = (n: number): string => String(n).padStart(2, "0");

function toZonedTimeParts(epochMs: number, timeZone: string): ScheduleTimeParts {
  const zdt = fromAbsolute(epochMs, timeZone);
  const ymd = toCalendarDate(zdt).toString();
  const hm = toTime(zdt).toString().slice(0, 5);
  return {
    y: zdt.year,
    m: zdt.month,
    d: zdt.day,
    hh: zdt.hour,
    mm: zdt.minute,
    ymd,
    hm,
    text: `${ymd} ${hm}`,
  };
}

export function toBeijingTime(epochMs: number): ScheduleTimeParts {
  return toZonedTimeParts(epochMs, "Asia/Shanghai");
}

export function toLocalTime(epochMs: number): ScheduleTimeParts {
  return toZonedTimeParts(epochMs, getLocalTimeZone());
}

export interface DatetimeScheduleInputOptions {
  readonly inputExpr: string;
  readonly targetText: string;
  readonly pressEscape?: boolean;
  readonly afterInsertDelayMs?: number;
  readonly afterEnterDelayMs?: number;
  readonly afterBlurDelayMs?: number;
}

/**
 * Shared text-based datetime schedule input filler (Douyin, Xiaohongshu).
 */
export async function fillDatetimeScheduleInput(
  ctx: AdapterRunContext,
  opts: DatetimeScheduleInputOptions,
): Promise<FieldDiagnostic> {
  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const i = ${opts.inputExpr}; i.focus(); i.select(); return true; })()`,
  );
  await ctx.driver.insertText(ctx.tabId, opts.targetText);
  await sleep(opts.afterInsertDelayMs ?? 350);
  await ctx.driver.pressKey(ctx.tabId, "Enter");
  await sleep(opts.afterEnterDelayMs ?? 450);
  if (opts.pressEscape) {
    await ctx.driver.pressKey(ctx.tabId, "Escape");
    await sleep(350);
  }
  await ctx.driver.evaluate(ctx.tabId, `(${opts.inputExpr}).blur()`);
  await sleep(opts.afterBlurDelayMs ?? 400);
  const got = await ctx.driver.evaluate<string>(ctx.tabId, `(${opts.inputExpr}).value || ''`);
  return got === opts.targetText
    ? fieldOk("schedule", got)
    : fieldMismatch("schedule", opts.targetText, got || "unset");
}
