import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, shallowRef } from "vue";

import { createTestSpace } from "../../__tests__/support/session-context";
import type { Space } from "../../model/space";
import {
  REFERENCE_READER_WIDTH_DEFAULT_PERCENT,
  SOURCE_READER_SPLIT_WIDTH_DEFAULT,
  SOURCE_READER_WIDTH_DEFAULT,
  type SourceReadingTarget,
} from "../../session/source-reader-target";
import { defaultSpaceViewSession, type SpaceViewSession } from "../../session/space-view-session";
import { useWorkbenchSessionPersistence } from "../../session/use-workbench-session-persistence";
import {
  createSpaceCanvasTab,
  createSpaceEditorTab,
  type SpaceWorkbenchTab,
} from "../../session/workbench-tab";

const SESSION_KEY = "knovum.workspace.workbench";

describe("useWorkbenchSessionPersistence", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it("debounces workbench session writes once ready, omits draft Spaces, and flushes on scope dispose", async () => {
    const draft = createTestSpace({ id: "draft", kind: "space", title: "Draft" });
    const canvas = createSpaceCanvasTab("inbox");
    const research = createSpaceCanvasTab("research");
    const editor = createSpaceEditorTab("inbox", "document", "draft-doc");
    const retained = new Map<string, { view: SpaceViewSession }>([
      [
        "research",
        {
          view: {
            ...defaultSpaceViewSession(),
            groupScopePath: ["grp-1"],
            activeSceneId: "scene-1",
            outlineExpandedIds: ["sec-1"],
            readingTarget: { nodeId: "doc-1", pane: "read", nonce: 1 },
            readerWidth: 52,
            readerFocusMode: true,
            backgroundPattern: "grid",
          },
        },
      ],
    ]);
    const source = {
      ready: ref(false),
      tabs: ref<readonly SpaceWorkbenchTab[]>([canvas, research, createSpaceCanvasTab("draft"), editor]),
      activeTabId: ref<string | undefined>(editor.id),
      activeSpaceId: ref<string | undefined>("inbox"),
      draftSpace: ref<Space | undefined>(draft),
      groupScopePath: ref<string[]>([]),
      activeSceneId: ref<string | undefined>(),
      outlineExpandedIds: shallowRef<string[]>(["inbox-sec"]),
      readingTarget: shallowRef<SourceReadingTarget | undefined>(),
      readerWidth: shallowRef(SOURCE_READER_WIDTH_DEFAULT),
      splitReaderWidth: shallowRef(SOURCE_READER_SPLIT_WIDTH_DEFAULT),
      referenceWidth: shallowRef(REFERENCE_READER_WIDTH_DEFAULT_PERCENT),
      readerFocusMode: shallowRef(false),
      backgroundPattern: shallowRef<"dots" | "grid" | "none" | undefined>(),
      runtime: { retained },
    };
    const scope = effectScope();
    scope.run(() => useWorkbenchSessionPersistence(source));

    source.activeTabId.value = canvas.id;
    await nextTick();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();

    source.ready.value = true;
    await flushPromises();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();

    vi.advanceTimersByTime(250);
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!)).toEqual({
      tabs: [
        { kind: "space", spaceId: "inbox" },
        { kind: "space", spaceId: "research" },
        { kind: "document", spaceId: "inbox", nodeId: "draft-doc" },
      ],
      activeIndex: 0,
      spaceViews: {
        inbox: { outlineExpandedIds: ["inbox-sec"] },
        research: {
          groupScopePath: ["grp-1"],
          activeSceneId: "scene-1",
          outlineExpandedIds: ["sec-1"],
          readingTarget: { nodeId: "doc-1", pane: "read" },
          readerWidth: 52,
          readerFocusMode: true,
          backgroundPattern: "grid",
        },
      },
    });

    source.activeTabId.value = research.id;
    await nextTick();
    scope.stop();
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!).activeIndex).toBe(1);
  });
});
