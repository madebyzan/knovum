import { flushPromises } from "@vue/test-utils";
import { expect, it, onTestFinished, vi } from "vitest";

import { ApplicationLeaveCancelled } from "../../../shared/contracts/application-leave";
import { createSpaceNode } from "../canvas/core/node";
import { createSpaceNotePayload } from "../model/tiptap-content";
import { showSpaceLibrary } from "../session/library-actions";
import { registerSpaceSessionParticipant } from "../session/session-participants";
import { openEditorTab } from "../session/workbench-navigation-actions";
import { activateTestEditor, createTestSessionState, createTestSpace } from "./support/session-context";

function setup() {
  const { state, context } = createTestSessionState({
    spaces: [createTestSpace({ thumbnailPath: "/cover.jpg" })],
  });
  state.thumbnailDirty.value = false;
  return { state, context };
}

it("waits for the editing session before showing the library", async () => {
  const { state, context } = setup();
  let accept!: () => void;
  onTestFinished(
    registerSpaceSessionParticipant({ commit: () => new Promise<void>((resolve) => (accept = resolve)) }),
  );
  const navigation = showSpaceLibrary(state, context, "all");
  await flushPromises();
  expect(state.surface.value.kind).toBe("canvas");
  accept();
  await navigation;
  expect(state.surface.value.kind).toBe("library");
});

it("preserves the current surface when an editor cancels library navigation", async () => {
  const { state, context } = setup();
  onTestFinished(
    registerSpaceSessionParticipant({
      commit: async () => {
        throw new ApplicationLeaveCancelled();
      },
    }),
  );
  await expect(Promise.resolve().then(() => showSpaceLibrary(state, context, "all"))).rejects.toBeInstanceOf(
    ApplicationLeaveCancelled,
  );
  expect(state.surface.value.kind).toBe("canvas");
});

it("keeps a document editor and its library filter after a failed save", async () => {
  const { state, context } = setup();
  activateTestEditor(context, "document", "doc-1");
  state.libraryScope.value = "favorites";
  onTestFinished(
    registerSpaceSessionParticipant({
      commit: async () => {
        throw new Error("Save failed");
      },
    }),
  );
  await expect(showSpaceLibrary(state, context, "all")).rejects.toThrow("Save failed");
  expect(state.surface.value).toEqual({ kind: "document", nodeId: "doc-1" });
  expect(state.libraryScope.value).toBe("favorites");
});

it("switches to the target document tab immediately on Frame 0 and flushes outgoing work in the background", async () => {
  const { state, context } = setup();
  activateTestEditor(context, "document", "first");
  state.nodes.value = ["first", "second"].map((id) =>
    createSpaceNode(createSpaceNotePayload(id), { x: 0, y: 0 }, id),
  );
  let accept!: () => void;
  const finalize = vi.fn<() => void>();
  onTestFinished(
    registerSpaceSessionParticipant({
      commit: () => new Promise<void>((resolve) => (accept = resolve)),
      finalize,
    }),
  );
  await openEditorTab(context, "document", "second");
  expect(state.surface.value).toEqual({ kind: "document", nodeId: "second" });
  expect(finalize).not.toHaveBeenCalled();
  accept();
  await flushPromises();
  expect(finalize).toHaveBeenCalledOnce();
});

it("keeps the current surface when opening an editor tab whose target node is unavailable", async () => {
  const { state, context } = setup();
  activateTestEditor(context, "document", "first");
  state.nodes.value = [createSpaceNode(createSpaceNotePayload("first"), { x: 0, y: 0 }, "first")];
  await expect(openEditorTab(context, "document", "removed")).rejects.toThrow(
    "Editor content is unavailable",
  );
  expect(state.surface.value).toEqual({ kind: "document", nodeId: "first" });
});
