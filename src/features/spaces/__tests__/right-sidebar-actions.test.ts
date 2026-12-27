import { describe, expect, it } from "vitest";

import { createSpaceNode } from "../canvas/core/node";
import { createSpaceNotePayload } from "../model/tiptap-content";
import { createSpacePlacement } from "../session/canvas/navigation-requests";
import { createRightSidebarActions } from "../session/right-sidebar-actions";
import { createSpaceState } from "../session/session-state";
import { openTestSpaceTab } from "./support/session-context";

function setup() {
  const state = createSpaceState();
  openTestSpaceTab(state, "inbox");
  state.nodes.value = [
    createSpaceNode(createSpaceNotePayload("Research"), { x: 0, y: 0 }, "note-1"),
    createSpaceNode(createSpaceNotePayload("Paper B"), { x: 100, y: 0 }, "note-2"),
    createSpaceNode(createSpaceNotePayload("Paper C"), { x: 200, y: 0 }, "note-3"),
    createSpaceNode(createSpaceNotePayload("Paper D"), { x: 300, y: 0 }, "note-4"),
    createSpaceNode(
      { kind: "video", title: "Interview", fileName: "a.mp4", assetPath: "/a.mp4" },
      { x: 0, y: 0 },
      "video-1",
    ),
    createSpaceNode(
      { kind: "object", title: "Claim", objectTypeId: "claim", status: "open", properties: {} },
      { x: 0, y: 0 },
      "object-1",
    ),
    createSpaceNode(
      { kind: "credential", title: "API Key", credentialKind: "api-key" },
      { x: 0, y: 0 },
      "credential-1",
    ),
  ];
  const placement = createSpacePlacement({
    insertionPoint: state.insertionPoint,
    revealRequest: state.revealRequest,
    viewportRequest: state.viewportRequest,
    zoomRequest: state.zoomRequest,
    selectionClearNonce: state.selectionClearNonce,
    sceneCue: state.sceneCue,
  });
  return {
    state,
    actions: createRightSidebarActions(state, placement, async () => {}),
  };
}

describe("Space context dock and reader actions", () => {
  it("opens Ask with an explicit contextual scope request", () => {
    const { state, actions } = setup();
    actions.requestAsk("selection");
    expect(state.askScopeRequest.value).toMatchObject({ scope: "selection", restart: false });
  });

  it("routes media citations directly to the unified Source Reader without triggering canvas playback", () => {
    const { state, actions } = setup();
    actions.openSource(
      {
        nodeId: "video-1",
        nodeTitle: "Interview",
        locator: { sourceRevision: "1", location: { kind: "media", startMs: 1200, endMs: 2400 } },
        text: "Key quote",
      },
      { reveal: false },
    );
    expect(state.readingTarget.value).toMatchObject({
      nodeId: "video-1",
      pane: "read",
      quote: "Key quote",
      autoplay: false,
      locator: { sourceRevision: "1", location: { kind: "media", startMs: 1200, endMs: 2400 } },
    });
    expect(state.mediaSeekRequest.value).toBeUndefined();
  });

  it("opens readable knowledge objects in read pane, non-readable nodes in info pane, and supports history back/forward", () => {
    const { state, actions } = setup();
    actions.openSourceReader({ nodeId: "note-1", pane: "read" });
    actions.openSourceReader({ nodeId: "object-1" });
    expect(state.readingTarget.value).toMatchObject({ nodeId: "object-1", pane: "read" });

    actions.openSourceReader({ nodeId: "credential-1" });
    expect(state.readingTarget.value).toMatchObject({ nodeId: "credential-1", pane: "info" });

    actions.stepReadingHistory(-1);
    expect(state.readingTarget.value).toMatchObject({ nodeId: "object-1", pane: "read" });

    actions.stepReadingHistory(1);
    expect(state.readingTarget.value).toMatchObject({ nodeId: "credential-1", pane: "info" });
  });

  it("reveals cited nodes without changing the user's canvas scale", () => {
    const { state, actions } = setup();
    actions.openSource({
      nodeId: "note-1",
      nodeTitle: "Research",
      locator: { sourceRevision: "1", location: { kind: "note" } },
    });
    expect(state.revealRequest.value).toMatchObject({
      ids: ["note-1"],
      mode: "ensure-visible",
    });
  });

  it("preserves Primary Reader and canvas viewport across nested A -> B -> C -> D reference navigation", () => {
    const { state, actions } = setup();
    actions.openSourceReader({
      nodeId: "note-1",
      pane: "read",
      locator: { sourceRevision: "1", location: { kind: "markdown", heading: "Intro" } },
    });
    actions.updatePrimaryViewState({ kind: "prose", scrollTop: 640 });
    const primaryNonce = state.readingTarget.value?.nonce;

    actions.openReference({ nodeId: "note-2", quote: "From B" }, { resetStack: true });
    actions.updateReferenceViewState({ kind: "prose", scrollTop: 220 });
    actions.openReference({ nodeId: "note-3", quote: "From C" });
    actions.openReference({ nodeId: "note-4", quote: "From D" });

    // Primary Reader is completely untouched and Canvas viewport never moved.
    expect(state.readingTarget.value?.nodeId).toBe("note-1");
    expect(state.readingTarget.value?.nonce).toBe(primaryNonce);
    expect(state.revealRequest.value).toBeUndefined();

    // Reference stack holds B -> C -> D with Back/Forward & direct jump.
    expect(state.referenceHistory.value.map((entry) => entry.nodeId)).toEqual(["note-2", "note-3", "note-4"]);
    expect(state.referenceHistoryIndex.value).toBe(2);

    actions.stepReferenceHistory(-1);
    expect(state.referenceTarget.value?.nodeId).toBe("note-3");

    actions.jumpReferenceHistory(0);
    expect(state.referenceTarget.value?.nodeId).toBe("note-2");
    expect(state.referenceTarget.value?.viewState).toEqual({ kind: "prose", scrollTop: 220 });

    // Clicking a fresh citation from Primary Reader starts a clean depth-1 reference stack.
    actions.openReference({ nodeId: "note-4", quote: "Fresh from A" }, { resetStack: true });
    expect(state.referenceHistory.value.map((entry) => entry.nodeId)).toEqual(["note-4"]);
    expect(state.referenceHistoryIndex.value).toBe(0);
  });

  it("closes the Reference Panel when Primary Reader switches to the same node to avoid side-by-side duplication", () => {
    const { state, actions } = setup();
    actions.openSourceReader({ nodeId: "note-1", pane: "read" });
    actions.openReference({ nodeId: "note-2" }, { resetStack: true });
    expect(state.referenceTarget.value?.nodeId).toBe("note-2");

    actions.openSourceReader({ nodeId: "note-2", pane: "read" });
    expect(state.readingTarget.value?.nodeId).toBe("note-2");
    expect(state.referenceTarget.value).toBeUndefined();
  });

  it("keeps single-pane readerWidth and dual-pane splitReaderWidth strictly isolated", () => {
    const { state, actions } = setup();
    actions.setReaderWidth(48);
    actions.setSplitReaderWidth(80);
    expect(state.readerWidth.value).toBe(48);
    expect(state.splitReaderWidth.value).toBe(80);
  });

  it("detects citation loops back to Primary Reader and jumps Primary only on explicit confirmation", () => {
    const { state, actions } = setup();
    actions.openSourceReader({ nodeId: "note-1", pane: "read" });
    actions.openReference({ nodeId: "note-2" }, { resetStack: true });

    actions.openReference({
      nodeId: "note-1",
      locator: { sourceRevision: "1", location: { kind: "markdown", heading: "Methods" } },
      quote: "Loop target",
    });

    expect(state.referenceLoopCue.value).toMatchObject({
      nodeId: "note-1",
      quote: "Loop target",
    });
    expect(state.referenceHistory.value.map((entry) => entry.nodeId)).toEqual(["note-2"]);

    actions.focusPrimaryFromLoopCue();
    expect(state.referenceLoopCue.value).toBeUndefined();
    expect(state.readingTarget.value).toMatchObject({ nodeId: "note-1", quote: "Loop target" });
    expect(state.readingHistory.value).toHaveLength(2);
  });

  it("promotes a reference into Primary Reader while preserving the prior primary in Primary history", () => {
    const { state, actions } = setup();
    actions.openSourceReader({ nodeId: "note-1", pane: "read" });
    actions.openReference({ nodeId: "note-2", quote: "Deep dive" }, { resetStack: true });

    actions.promoteReferenceToPrimary();
    expect(state.referenceTarget.value).toBeUndefined();
    expect(state.readingTarget.value).toMatchObject({ nodeId: "note-2", quote: "Deep dive" });

    actions.stepReadingHistory(-1);
    expect(state.readingTarget.value?.nodeId).toBe("note-1");
  });

  it("keeps unavailable referenced sources recoverable in the Reference Panel without affecting Primary", () => {
    const { state, actions } = setup();
    actions.openSourceReader({ nodeId: "note-1", pane: "read" });
    actions.openReference(
      { nodeId: "missing-node", nodeTitle: "Deleted Paper", citationState: "stale" },
      { resetStack: true },
    );

    expect(state.readingTarget.value?.nodeId).toBe("note-1");
    expect(state.referenceTarget.value).toMatchObject({
      nodeId: "missing-node",
      nodeTitle: "Deleted Paper",
      citationState: "stale",
    });
  });
});
