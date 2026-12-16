import { describe, expect, it } from "vitest";

import { registerSpaceSessionParticipant } from "../session/session-participants";
import { commitActiveSpaceSession, transitionActiveSpaceSession } from "../session/space-transition";
import { createSpaceHistoryState } from "../structure/history/history-state";
import { beginSpaceMutation } from "../structure/history/mutation-barrier";
import { createTestSessionContext } from "./support/session-context";

describe("space transition", () => {
  it("drains active mutations before the final canvas persistence flush", async () => {
    const calls: string[] = [];
    const { history } = createSpaceHistoryState();
    const releaseMutation = beginSpaceMutation(history);
    const detachContent = registerSpaceSessionParticipant({
      commit: async () => void calls.push("content"),
    });
    const detachPersistence = registerSpaceSessionParticipant({
      commit: async () => void calls.push("persistence"),
      phase: "persistence",
    });
    const detachLayout = registerSpaceSessionParticipant({
      commit: async () => void calls.push("layout"),
      phase: "layout",
    });
    const transition = transitionActiveSpaceSession(
      createTestSessionContext({ history, captureOverview: () => void calls.push("capture") }),
      async () => void calls.push("transition"),
    );

    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(["content"]);
    releaseMutation();
    await transition;

    expect(calls).toEqual(["content", "layout", "persistence", "transition"]);
    detachContent();
    detachPersistence();
    detachLayout();
  });

  it("captures an immediate overview when committing on close", async () => {
    const calls: string[] = [];
    const { history } = createSpaceHistoryState();
    const detachContent = registerSpaceSessionParticipant({
      commit: async () => void calls.push("content"),
    });
    const detachPersistence = registerSpaceSessionParticipant({
      commit: async () => void calls.push("persistence"),
      phase: "persistence",
    });

    await commitActiveSpaceSession(
      createTestSessionContext({ history, captureOverview: () => void calls.push("capture") }),
    );

    expect(calls).toEqual(["content", "persistence", "capture"]);
    detachContent();
    detachPersistence();
  });
});
