import { describe, expect, it } from "vitest";

import {
  formatReaderSnapshotLocation,
  sameReaderLocation,
  type ReaderLocationSnapshot,
} from "../reader-navigation-snapshot";
import {
  canStepBack,
  canStepForward,
  createNavigationStack,
  currentNavigationEntry,
  EMPTY_NAVIGATION_STACK,
  jumpNavigationStack,
  pushNavigationEntry,
  stepNavigationStack,
  updateCurrentEntryViewState,
} from "../reader-navigation-stack";

function pdfSnapshot(nodeId: string, page: number, quote?: string): ReaderLocationSnapshot {
  return {
    nodeId,
    pane: "read",
    locator: { sourceRevision: "rev-1", location: { kind: "pdf", page } },
    ...(quote ? { quote } : {}),
  };
}

describe("ReaderNavigationStack", () => {
  it("supports unlimited-depth A -> B -> C -> D push, back/forward, and direct breadcrumb jump", () => {
    let stack = createNavigationStack(pdfSnapshot("doc-b", 27));
    stack = pushNavigationEntry(stack, pdfSnapshot("doc-c", 12));
    stack = pushNavigationEntry(stack, pdfSnapshot("doc-d", 4));

    expect(stack.entries).toHaveLength(3);
    expect(stack.index).toBe(2);
    expect(currentNavigationEntry(stack)?.nodeId).toBe("doc-d");
    expect(canStepBack(stack)).toBe(true);
    expect(canStepForward(stack)).toBe(false);

    stack = stepNavigationStack(stack, -1);
    expect(currentNavigationEntry(stack)?.nodeId).toBe("doc-c");
    expect(canStepForward(stack)).toBe(true);

    stack = jumpNavigationStack(stack, 0);
    expect(currentNavigationEntry(stack)?.nodeId).toBe("doc-b");
    expect(canStepBack(stack)).toBe(false);
    expect(canStepForward(stack)).toBe(true);
  });

  it("truncates forward branch when pushing from an earlier history index", () => {
    let stack = createNavigationStack(pdfSnapshot("doc-b", 27));
    stack = pushNavigationEntry(stack, pdfSnapshot("doc-c", 12));
    stack = pushNavigationEntry(stack, pdfSnapshot("doc-d", 4));
    stack = jumpNavigationStack(stack, 0);
    stack = pushNavigationEntry(stack, pdfSnapshot("doc-e", 9));

    expect(stack.entries.map((entry) => entry.nodeId)).toEqual(["doc-b", "doc-e"]);
    expect(stack.index).toBe(1);
    expect(canStepForward(stack)).toBe(false);
  });

  it("keeps distinct locations within the same source as separate entries while deduplicating identical visits", () => {
    let stack = createNavigationStack(pdfSnapshot("doc-a", 12));
    stack = pushNavigationEntry(stack, pdfSnapshot("doc-a", 28));
    expect(stack.entries).toHaveLength(2);
    expect(stack.entries.map((entry) => formatReaderSnapshotLocation(entry))).toEqual(["p.12", "p.28"]);

    stack = pushNavigationEntry(stack, pdfSnapshot("doc-a", 28));
    expect(stack.entries).toHaveLength(2);

    stack = pushNavigationEntry(stack, pdfSnapshot("doc-a", 28, "Distinct passage"));
    expect(stack.entries).toHaveLength(3);
  });

  it("captures and preserves per-entry ReaderViewState across back and forward steps", () => {
    let stack = createNavigationStack(pdfSnapshot("doc-b", 27));
    stack = updateCurrentEntryViewState(stack, {
      kind: "pdf",
      page: 29,
      scalePercent: 135,
      spreadMode: 1,
      scrollTop: 480,
    });
    stack = pushNavigationEntry(stack, {
      nodeId: "media-1",
      pane: "read",
      locator: { sourceRevision: "rev-2", location: { kind: "media", startMs: 92_000, endMs: 98_000 } },
    });

    stack = stepNavigationStack(stack, -1);
    expect(currentNavigationEntry(stack)?.viewState).toEqual({
      kind: "pdf",
      page: 29,
      scalePercent: 135,
      spreadMode: 1,
      scrollTop: 480,
    });
  });

  it("enforces maxDepth trimming and formats snapshot locations cleanly", () => {
    let stack = EMPTY_NAVIGATION_STACK;
    for (let page = 1; page <= 6; page += 1) {
      stack = pushNavigationEntry(stack, pdfSnapshot("doc-a", page), 4);
    }
    expect(stack.entries).toHaveLength(4);
    expect(formatReaderSnapshotLocation(stack.entries[0]!)).toBe("p.3");
    expect(formatReaderSnapshotLocation(stack.entries[3]!)).toBe("p.6");
    expect(sameReaderLocation(pdfSnapshot("doc-a", 1), pdfSnapshot("doc-a", 2))).toBe(false);
    expect(sameReaderLocation(pdfSnapshot("doc-a", 1), pdfSnapshot("doc-a", 1))).toBe(true);
  });
});
