import type { KnowledgeMatchResponse } from "../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import { extractInboxNodeQueryText } from "../../model/inbox-triage/triage-suggestions";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { matchInboxTriageKnowledge } from "../../structure/inbox-triage-operations";

const MATCH_WORKER_CONCURRENCY = 3;
const VIEWPORT_PRIORITY_BUFFER_COUNT = 4;

interface InboxTriageMatcherOptions {
  readonly nodes: readonly SpaceCanvasNode[];
  readonly targetSpaceIds: readonly string[];
  readonly onMatch: (nodeId: string, response: KnowledgeMatchResponse) => void;
  readonly onError: (nodeId: string) => void;
  readonly onProgress: (matchedCount: number) => void;
  readonly onComplete: () => void;
}

export interface InboxTriageMatcher {
  setVisibleRange(startIndex: number, endIndex: number): void;
  skip(nodeIds: ReadonlySet<string>): void;
  cancel(): void;
}

type SlotState = "pending" | "active" | "done";

export function createInboxTriageMatcher(options: InboxTriageMatcherOptions): InboxTriageMatcher {
  const { nodes, targetSpaceIds, onMatch, onError, onProgress, onComplete } = options;
  const states: SlotState[] = nodes.map(() => "pending");
  const indexByNodeId = new Map(nodes.map((node, index) => [node.id, index]));

  let visibleStart = 0;
  let visibleEnd = Math.min(nodes.length - 1, 12);
  let cancelled = false;
  let activeWorkers = 0;
  let matchedCount = 0;
  let remainingPending = nodes.length;

  function pickNextPendingIndex(): number | undefined {
    const start = Math.max(0, visibleStart - VIEWPORT_PRIORITY_BUFFER_COUNT);
    const end = Math.min(nodes.length - 1, visibleEnd + VIEWPORT_PRIORITY_BUFFER_COUNT);
    for (let index = start; index <= end; index += 1) {
      if (states[index] === "pending") return index;
    }
    for (let index = 0; index < nodes.length; index += 1) {
      if (states[index] === "pending") return index;
    }
    return undefined;
  }

  function finishIfIdle() {
    if (!cancelled && activeWorkers === 0 && remainingPending === 0) {
      onComplete();
    }
  }

  async function runSlot(index: number): Promise<void> {
    const node = nodes[index]!;
    const query = extractInboxNodeQueryText(node);
    try {
      const response = await matchInboxTriageKnowledge({
        query: query.title || null,
        title: query.title || null,
        text: query.text || null,
        url: query.url ?? null,
        spaceIds: [...targetSpaceIds],
        limit: 6,
      });
      if (cancelled || states[index] === "done") return;
      states[index] = "done";
      matchedCount += 1;
      onMatch(node.id, response);
      onProgress(matchedCount);
    } catch {
      if (cancelled || states[index] === "done") return;
      states[index] = "done";
      matchedCount += 1;
      onError(node.id);
      onProgress(matchedCount);
    } finally {
      activeWorkers -= 1;
      runNextForWorker();
    }
  }

  function runNextForWorker(): void {
    if (cancelled) return;
    const index = pickNextPendingIndex();
    if (index === undefined) {
      finishIfIdle();
      return;
    }

    states[index] = "active";
    remainingPending -= 1;
    activeWorkers += 1;
    void runSlot(index);
  }

  const workerCount = Math.min(MATCH_WORKER_CONCURRENCY, nodes.length);
  if (workerCount === 0) {
    onComplete();
  } else {
    for (let worker = 0; worker < workerCount; worker += 1) {
      runNextForWorker();
    }
  }

  return {
    setVisibleRange(startIndex: number, endIndex: number) {
      visibleStart = startIndex;
      visibleEnd = endIndex;
    },
    skip(nodeIds: ReadonlySet<string>) {
      for (const nodeId of nodeIds) {
        const index = indexByNodeId.get(nodeId);
        if (index === undefined) continue;
        if (states[index] === "pending") remainingPending -= 1;
        states[index] = "done";
      }
      finishIfIdle();
    },
    cancel() {
      cancelled = true;
    },
  };
}
