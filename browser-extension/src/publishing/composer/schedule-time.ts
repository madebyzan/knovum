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

function formatTimeParts(parts: {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
}): ScheduleTimeParts {
  const ymd = `${parts.y}-${pad2(parts.m)}-${pad2(parts.d)}`;
  const hm = `${pad2(parts.hh)}:${pad2(parts.mm)}`;
  return { ...parts, ymd, hm, text: `${ymd} ${hm}` };
}

export function toBeijingTime(epochMs: number): ScheduleTimeParts {
  const dt = new Date(epochMs + 8 * 3_600_000);
  return formatTimeParts({
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
    hh: dt.getUTCHours(),
    mm: dt.getUTCMinutes(),
  });
}

export function toLocalTime(epochMs: number): ScheduleTimeParts {
  const dt = new Date(epochMs);
  return formatTimeParts({
    y: dt.getFullYear(),
    m: dt.getMonth() + 1,
    d: dt.getDate(),
    hh: dt.getHours(),
    mm: dt.getMinutes(),
  });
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
