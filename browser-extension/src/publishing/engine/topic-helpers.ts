import { repeatUntil, runSequential, sleep } from "../drivers/driver-contract";
import type { AdapterRunContext } from "./adapter-contract";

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
