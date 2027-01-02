import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { expect, it, onTestFinished, vi } from "vitest";
import { ref } from "vue";

import { i18n } from "../../../foundation/i18n/instance";
import { deferred } from "../../../shared/__tests__/support/deferred";
import { createSpaceNode } from "../canvas/core/node";
import { createContextDock } from "../canvas/host/use-context-dock";
import { useSpaceCommands } from "../commands/use-space-commands";
import { registerDocumentEditCommands } from "../document-editing/document-edit-commands";
import { registerDocumentSessionAdapter } from "../document-editing/document-session-store";
import { createSpaceNotePayload } from "../model/tiptap-content";
import { registerSpaceSessionParticipant } from "../session/session-participants";
import { useSpaceStore } from "../session/space-store";
import { openStoreSpaceTab } from "./support/session-context";

vi.mock("../enrichment/use-enrichment-job-observation", () => ({ useEnrichmentJobObservation: () => {} }));

it("routes commands and contextual panes to the active work surface", async () => {
  registerDocumentSessionAdapter();
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useSpaceStore();
  openStoreSpaceTab(store, "inbox");
  store.nodes = [createSpaceNode(createSpaceNotePayload("Note"), { x: 0, y: 0 }, "note")];
  const undo = vi.fn<() => void>();
  onTestFinished(
    registerDocumentEditCommands({
      canUndo: () => true,
      canRedo: () => false,
      undo,
      redo: () => {},
      find: () => {},
      hasOutline: () => true,
      focusOutline: () => {},
      save: async () => {},
    }),
  );
  const openPane = vi.fn<() => void>();
  const dock = createContextDock({ open: openPane, close: () => {} });
  let commands!: ReturnType<typeof useSpaceCommands>;
  const wrapper = mount(
    {
      setup() {
        commands = useSpaceCommands({
          sidebar: { pinned: ref(false), reveal: () => {}, collapse: () => {}, dismissPreview: () => {} },
          rightSidebar: { open: () => {}, close: () => {} },
        });
        return () => null;
      },
    },
    { global: { plugins: [pinia, i18n] } },
  );
  onTestFinished(() => wrapper.unmount());
  expect(commands.value.map(({ id }) => id)).toContain("spaces.zoom-in");
  expect(store.workbench.outline).toBe(true);
  const save = deferred<void>();
  onTestFinished(registerSpaceSessionParticipant({ commit: () => save.promise }));
  const switching = store.openDocumentEditor("note");
  expect(commands.value.map(({ id }) => id)).not.toContain("spaces.zoom-in");
  save.resolve();
  await switching;
  expect(store.workbench.rightSidebar).toBe(true);
  expect(store.workbench.outline).toBe(false);
  expect(commands.value.map(({ id }) => id)).not.toContain("spaces.zoom-in");
  commands.value.find(({ id }) => id === "document.undo")!.run();
  expect(undo).toHaveBeenCalledOnce();
  dock.openSource({
    nodeId: "note",
    nodeTitle: "Note",
    locator: { sourceRevision: "1", location: { kind: "note" } },
  });
  expect(store.readingTarget?.nodeId).toBe("note");
  expect(openPane).not.toHaveBeenCalled();
  expect(store.revealRequest).toBeUndefined();
  await store.openSpace("inbox");
  expect(store.surface.kind).toBe("canvas");
  expect(store.readingTarget?.nodeId).toBe("note");
  expect(store.workbench.outline).toBe(true);
  await store.activateTab(store.editorTabs.at(-1)!.id);
  expect(store.surface.kind).toBe("document");
  await store.openSpaceCanvas();
  expect(store.surface.kind).toBe("canvas");
  expect(store.workbench.outline).toBe(true);
});

it("reports an uninitialized surface and withholds workspace commands before initialization", () => {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useSpaceStore();

  expect(store.surface).toEqual({ kind: "uninitialized" });
  expect(store.workbench).toEqual({
    ready: false,
    tabSurface: false,
    canvas: false,
    outline: false,
    rightSidebar: false,
  });

  let commands!: ReturnType<typeof useSpaceCommands>;
  const wrapper = mount(
    {
      setup() {
        commands = useSpaceCommands({
          sidebar: { pinned: ref(false), reveal: () => {}, collapse: () => {}, dismissPreview: () => {} },
          rightSidebar: { open: () => {}, close: () => {} },
        });
        return () => null;
      },
    },
    { global: { plugins: [pinia, i18n] } },
  );
  onTestFinished(() => wrapper.unmount());

  expect(commands.value).toEqual([]);
});
