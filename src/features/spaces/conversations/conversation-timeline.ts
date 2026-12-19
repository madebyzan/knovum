import { sumBy } from "es-toolkit";

import type { ConversationMessage } from "../../../shared/contracts/generated/spaces/ConversationMessage";
import { isRunning, isUnfinished, type ActivityItem } from "./conversation-activity-projection";
import type { TranscriptStep } from "./conversation-transcript";

/**
 * What a turn shows, top to bottom: the reasoning it shared, the words it wrote along the way,
 * the tools it called between them — consecutive calls folded into one group — and stored answers.
 */
export type TimelineBlock =
  | { kind: "thinking"; key: string; text: string; durationMs?: number | undefined }
  | { kind: "text"; key: string; text: string }
  | { kind: "tools"; key: string; items: readonly ActivityItem[] }
  | { kind: "answer"; key: string; message: ConversationMessage; final: boolean };

type ToolGroup = { kind: "tools"; key: string; ids: string[] };

/**
 * Keys follow the transcript, not the screen: the n-th thought, block of words, and group of calls
 * keep their keys while the calls before them are still being looked up. A block therefore keeps
 * its element — and its open or closed state — as the run goes on and when it settles.
 */
export function conversationTimeline(
  steps: readonly TranscriptStep[],
  tools: ReadonlyMap<string, ActivityItem>,
): TimelineBlock[] {
  const blocks: (Exclude<TimelineBlock, { kind: "tools" }> | ToolGroup)[] = [];
  let thoughts = 0;
  let texts = 0;
  let groups = 0;
  for (const step of steps) {
    const last = blocks.at(-1);
    if (step.kind === "tool") {
      if (last?.kind === "tools") last.ids.push(step.id);
      else blocks.push({ kind: "tools", key: `tools:${groups++}`, ids: [step.id] });
    } else if (step.kind === "answer") {
      blocks.push({ kind: "answer", key: step.message.id, message: step.message, final: false });
    } else if (step.kind === "thinking") {
      if (step.text.trim())
        blocks.push({
          kind: "thinking",
          key: `thinking:${thoughts++}`,
          text: step.text,
          durationMs: step.durationMs,
        });
    } else if (step.text.trim()) {
      blocks.push({ kind: "text", key: `text:${texts++}`, text: step.text });
    }
  }
  const finalAnswer = blocks.findLast((block) => block.kind === "answer");
  if (finalAnswer) finalAnswer.final = true;
  return blocks.flatMap((block) => (block.kind === "tools" ? toolBlock(block, tools) : [block]));
}

/**
 * A group lists its calls in the order the ledger saw them, which is the order a finished run
 * reads back; a group whose calls are not in the ledger yet has nothing to show.
 */
function toolBlock({ key, ids }: ToolGroup, tools: ReadonlyMap<string, ActivityItem>): TimelineBlock[] {
  const members = new Set(ids);
  const items = [...tools.values()].filter((item) => members.has(item.id));
  return items.length ? [{ kind: "tools", key, items }] : [];
}

export interface PartitionedTurn {
  readonly process: readonly TimelineBlock[];
  readonly finalBlocks: readonly TimelineBlock[];
  readonly hasFinalAnswer: boolean;
}

/**
 * Separates intermediate reasoning, tool calls, and narration from the turn's final answer so
 * multi-step execution traces fold cleanly into one collapsible pill once the answer arrives.
 */
export function partitionTurnTimeline(
  blocks: readonly TimelineBlock[],
  runState: "active" | "settled",
): PartitionedTurn {
  const hasProcess = blocks.some((block) => block.kind === "thinking" || block.kind === "tools");
  if (!hasProcess) {
    return { process: [], finalBlocks: blocks, hasFinalAnswer: blocks.length > 0 };
  }
  const lastAnswerIdx = blocks.findLastIndex((block) => block.kind === "answer");
  if (lastAnswerIdx !== -1) {
    return {
      process: blocks.slice(0, lastAnswerIdx),
      finalBlocks: blocks.slice(lastAnswerIdx),
      hasFinalAnswer: true,
    };
  }
  const last = blocks.at(-1);
  if (runState === "active" && last?.kind === "text") {
    return {
      process: blocks.slice(0, -1),
      finalBlocks: [last],
      hasFinalAnswer: true,
    };
  }
  return { process: blocks, finalBlocks: [], hasFinalAnswer: false };
}

export interface ProcessTimelineSnapshot {
  readonly thinkingCount: number;
  readonly totalThinkingSeconds: number;
  readonly toolCount: number;
  readonly hasUnfinished: boolean;
  readonly runningTool: ActivityItem | undefined;
  readonly isThinkingNow: boolean;
}

export function summarizeProcessBlocks(
  blocks: readonly TimelineBlock[],
  runState: "active" | "settled",
): ProcessTimelineSnapshot {
  const thoughts = blocks.filter(
    (b): b is Extract<TimelineBlock, { kind: "thinking" }> => b.kind === "thinking",
  );
  const allTools = blocks.flatMap((b) => (b.kind === "tools" ? b.items : []));
  const totalThinkingMs = sumBy(thoughts, (b) => b.durationMs ?? 0);
  const hasUnfinished = allTools.some((item) => isUnfinished(item, runState));
  const runningTool = runState === "active" ? allTools.findLast((item) => isRunning(item)) : undefined;
  const tail = blocks.at(-1);
  return {
    thinkingCount: thoughts.length,
    totalThinkingSeconds: Math.round(totalThinkingMs / 1000),
    toolCount: allTools.length,
    hasUnfinished,
    runningTool,
    isThinkingNow: runState === "active" && tail?.kind === "thinking",
  };
}
