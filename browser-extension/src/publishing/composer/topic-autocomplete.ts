import { repeatUntil, runSequential, sleep } from "../drivers/driver-contract";
import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMissing,
  fieldOk,
  normalizeUniqueTags,
} from "./adapter-contract";

async function pickSingleTopic(
  ctx: AdapterRunContext,
  tag: string,
  itemsExpr: string,
  realClick: boolean,
): Promise<boolean> {
  const hashTag = `#${tag}`;
  await ctx.driver.insertText(ctx.tabId, hashTag);
  const findExpr = `(${itemsExpr}).filter((e) => e.getClientRects().length > 0).find((e) => (e.innerText || "").split("\\n")[0].trim() === ${JSON.stringify(hashTag)}) || null`;

  const picked = await repeatUntil(8, async () => {
    await sleep(450);
    const state = await ctx.driver.evaluate<"none" | "nomatch" | "found" | "picked">(
      ctx.tabId,
      `(() => {
        const items = (${itemsExpr}).filter((e) => e.getClientRects().length > 0);
        const hit = items.find((e) => (e.innerText || "").split("\\n")[0].trim() === ${JSON.stringify(hashTag)});
        if (hit) { ${realClick ? 'return "found";' : 'hit.click(); return "picked";'} }
        return items.length > 0 ? "nomatch" : "none";
      })()`,
    );
    if (state === "picked") return true;
    if (state === "found") return ctx.driver.click(ctx.tabId, findExpr);
    return false;
  });

  if (!picked) await ctx.driver.insertText(ctx.tabId, " ");
  await sleep(350);
  return picked;
}

/**
 * Shared `#topic` autocomplete selector (Xiaohongshu, Douyin).
 * Only picks exact first-line matches; unmatched topics stay plain text and are reported cleanly.
 */
export async function pickTopicsAutocomplete(
  ctx: AdapterRunContext,
  opts: {
    topics: readonly string[];
    itemsExpr: string;
    realClick?: boolean;
    maxTopics?: number;
  },
): Promise<{ picked: string[]; plain: string[] }> {
  const picked: string[] = [];
  const plain: string[] = [];
  const list = opts.topics
    .map((raw) => raw.replace(/^#+/u, "").trim())
    .filter(Boolean)
    .slice(0, opts.maxTopics ?? 10);

  await runSequential(list, async (tag) => {
    const ok = await pickSingleTopic(ctx, tag, opts.itemsExpr, Boolean(opts.realClick));
    (ok ? picked : plain).push(tag);
  });
  return { picked, plain };
}

export interface DropdownOptionTagsOptions {
  readonly rawTags: readonly string[];
  readonly maxTags: number;
  readonly triggerExpr: string;
  readonly inputExpr: string;
  readonly optionSelector: string;
  readonly excludeOptionClasses?: readonly string[];
  readonly waitInputTimeoutMs?: number;
  readonly triggerDelayMs?: number;
  readonly emptyMessage: string;
}

async function pickSingleDropdownOptionTag(
  ctx: AdapterRunContext,
  tag: string,
  opts: DropdownOptionTagsOptions,
): Promise<boolean> {
  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${opts.inputExpr})`))) {
    await ctx.driver.click(ctx.tabId, opts.triggerExpr);
    await sleep(opts.triggerDelayMs ?? 250);
  }
  const hasInput = opts.waitInputTimeoutMs
    ? Boolean(
        await ctx.driver.waitFor(ctx.tabId, `!!(${opts.inputExpr})`, { timeoutMs: opts.waitInputTimeoutMs }),
      )
    : await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${opts.inputExpr})`);
  if (!hasInput) return false;

  await ctx.driver.evaluate(
    ctx.tabId,
    `(() => { const el = ${opts.inputExpr}; if (!el) return false; el.focus(); el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
  );
  await ctx.driver.insertText(ctx.tabId, tag);
  await sleep(450);

  const excludeClasses = opts.excludeOptionClasses ?? [];
  const pickedOption = await ctx.driver.evaluate<boolean>(
    ctx.tabId,
    `(() => {
      const want = ${JSON.stringify(tag.toLowerCase())};
      const excluded = ${JSON.stringify(excludeClasses)};
      const opts = [...document.querySelectorAll(${JSON.stringify(opts.optionSelector)})]
        .filter((el) => el.getClientRects().length > 0 && !excluded.some((cls) => el.classList.contains(cls)));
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

/**
 * Shared dropdown search-and-click taxonomy selector (Juejin tags, Zhihu topics).
 */
export async function pickDropdownOptionTags(
  ctx: AdapterRunContext,
  opts: DropdownOptionTagsOptions,
): Promise<FieldDiagnostic | null> {
  const tags = normalizeUniqueTags(opts.rawTags, opts.maxTags);
  if (tags.length === 0) return null;

  let picked = 0;
  await runSequential(tags, async (tag) => {
    if (await pickSingleDropdownOptionTag(ctx, tag, opts)) picked += 1;
  });
  return picked > 0 ? fieldOk("tags", `${picked}/${tags.length}`) : fieldMissing("tags", opts.emptyMessage);
}
