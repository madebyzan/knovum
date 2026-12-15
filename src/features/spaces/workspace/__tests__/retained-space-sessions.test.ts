import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { deferred } from "../../../../shared/__tests__/support/deferred";
import { createTestSessionContext, createTestSpace } from "../../__tests__/support/session-context";
import { createSpaceNode } from "../../canvas/core/node";
import { createSpaceNotePayload } from "../../model/tiptap-content";
import type { SpaceSessionContent } from "../../session/space-projection";
import { closeWorkbenchTab } from "../../session/workbench-close-actions";
import { openSpace } from "../../session/workbench-navigation-actions";
import { findSpaceCanvasTab } from "../../session/workbench-tab";
import { beginSpaceMutation } from "../../structure/history/mutation-barrier";

const repository = vi.hoisted(() => ({
  load: vi.fn<(spaceId: string, knownRevision?: string) => Promise<SpaceSessionContent | undefined>>(),
}));
vi.mock("../../session/space-projection", () => ({ loadSpaceSessionProjection: repository.load }));
vi.mock("../../session/space-operations", () => ({
  markSpaceOpened: vi.fn<() => Promise<void>>().mockResolvedValue(),
}));

function content(...nodeIds: string[]): SpaceSessionContent {
  return {
    nodes: nodeIds.map((id) => createSpaceNode(createSpaceNotePayload(id), { x: 0, y: 0 }, id)),
    scenes: [],
    relations: [],
    editSnapshot: { editRevision: 0, structure: [], layouts: [], relationStyles: [] },
  };
}

function shownNodeIds(context: ReturnType<typeof createTestSessionContext>) {
  return context.nodes.value.map(({ id }) => id);
}

/** Inbox is active; Research was opened from storage, so leaving it retained its session. */
async function withResearchRetained() {
  const context = createTestSessionContext({
    spaces: [createTestSpace(), createTestSpace({ id: "research", kind: "space", title: "Research" })],
  });
  context.nodes.value = content("inbox-note").nodes;
  repository.load.mockResolvedValueOnce(content("research-note"));
  await openSpace(context, "research");
  repository.load.mockResolvedValueOnce(content("inbox-note"));
  await openSpace(context, "inbox");
  await vi.advanceTimersByTimeAsync(250);
  await flushPromises();
  repository.load.mockReset();
  return context;
}

beforeEach(() => {
  vi.useFakeTimers();
  repository.load.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

it("shows a Space it retained at once and revalidates it in the background", async () => {
  const context = await withResearchRetained();
  const read = deferred<SpaceSessionContent>();
  repository.load.mockReturnValueOnce(read.promise);

  await openSpace(context, "research");

  expect(context.activeSpaceId.value).toBe("research");
  expect(shownNodeIds(context)).toEqual(["research-note"]);
  expect(repository.load).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(250);
  expect(repository.load).toHaveBeenCalledExactlyOnceWith("research");
  read.resolve(content("research-note", "published-meanwhile"));
  await flushPromises();
  expect(shownNodeIds(context)).toEqual(["research-note", "published-meanwhile"]);
});

it("reads again when a local edit overlapped the revalidation", async () => {
  const context = await withResearchRetained();
  const overlapped = deferred<SpaceSessionContent>();
  repository.load.mockReturnValueOnce(overlapped.promise).mockResolvedValueOnce(content("after-edit"));

  await openSpace(context, "research");
  await vi.advanceTimersByTimeAsync(250);
  expect(repository.load).toHaveBeenCalledOnce();
  beginSpaceMutation(context.history)();
  overlapped.resolve(content("before-edit"));
  await flushPromises();

  expect(repository.load).toHaveBeenCalledTimes(2);
  expect(shownNodeIds(context)).toEqual(["after-edit"]);
});

it("releases a retained session with its Space's last tab", async () => {
  const context = await withResearchRetained();
  await closeWorkbenchTab(context, findSpaceCanvasTab(context.tabs.value, "research")!.id);
  expect(context.runtime.retained.has("research")).toBe(false);
  repository.load.mockResolvedValueOnce(content("research-note"));

  await openSpace(context, "research");

  expect(repository.load).toHaveBeenCalledExactlyOnceWith("research");
});

it("keeps the object of every node a revalidation found unchanged", async () => {
  const context = await withResearchRetained();
  const [kept] = context.runtime.retained.get("research")!.content.nodes;
  repository.load.mockResolvedValueOnce(content("research-note", "published-meanwhile"));
  await openSpace(context, "research");
  await vi.advanceTimersByTimeAsync(250);
  await flushPromises();

  expect(context.nodes.value[0]).toBe(kept);
  expect(shownNodeIds(context)).toEqual(["research-note", "published-meanwhile"]);
});

it("preserves per-Space group scope, active scene, outline expansion, and reader state across switches", async () => {
  const context = await withResearchRetained();
  await openSpace(context, "research");
  context.groupScopePath.value = ["grp-1"];
  context.activeSceneId.value = "scene-1";
  context.outlineExpandedIds.value = ["sec-1"];
  context.readingTarget.value = { nodeId: "research-note", pane: "read", nonce: 2 };
  context.readerWidth.value = 54;
  context.readerFocusMode.value = true;
  context.backgroundPattern.value = "grid";

  await openSpace(context, "inbox");
  expect(context.groupScopePath.value).toEqual([]);
  expect(context.activeSceneId.value).toBeUndefined();
  expect(context.outlineExpandedIds.value).toEqual([]);
  expect(context.readingTarget.value).toBeUndefined();
  expect(context.readerWidth.value).toBe(44);
  expect(context.readerFocusMode.value).toBe(false);
  expect(context.backgroundPattern.value).toBeUndefined();

  await openSpace(context, "research");
  expect(context.groupScopePath.value).toEqual(["grp-1"]);
  expect(context.activeSceneId.value).toBe("scene-1");
  expect(context.outlineExpandedIds.value).toEqual(["sec-1"]);
  expect(context.readingTarget.value).toMatchObject({ nodeId: "research-note", pane: "read" });
  expect(context.readerWidth.value).toBe(54);
  expect(context.readerFocusMode.value).toBe(true);
  expect(context.backgroundPattern.value).toBe("grid");
});

it("short-circuits background revalidation when the backend reports an unchanged sessionRevision", async () => {
  const context = createTestSessionContext({
    spaces: [createTestSpace(), createTestSpace({ id: "research", kind: "space", title: "Research" })],
  });
  const researchContent = { ...content("research-note"), sessionRevision: "v1:rev-42" };
  repository.load.mockResolvedValueOnce(researchContent);
  await openSpace(context, "research");
  repository.load.mockResolvedValueOnce(content("inbox-note"));
  await openSpace(context, "inbox");
  await vi.advanceTimersByTimeAsync(250);
  await flushPromises();
  repository.load.mockReset();

  const existingNodes = context.runtime.retained.get("research")!.content.nodes;
  repository.load.mockResolvedValueOnce(undefined);
  await openSpace(context, "research");
  await vi.advanceTimersByTimeAsync(250);
  await flushPromises();

  expect(repository.load).toHaveBeenCalledExactlyOnceWith("research", "v1:rev-42");
  expect(context.nodes.value).toBe(existingNodes);
});
