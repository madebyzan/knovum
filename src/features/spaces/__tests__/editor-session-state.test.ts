import { createPinia, setActivePinia } from "pinia";
import { beforeEach, expect, it } from "vitest";

import { createSpaceNode } from "../canvas/core/node";
import { useDocumentSessionStore } from "../document-editing/document-session-store";
import { createSpaceNotePayload } from "../model/tiptap-content";

beforeEach(() => setActivePinia(createPinia()));

it("keeps a dirty document draft on external changes or removal", () => {
  const store = useDocumentSessionStore();
  const node = createSpaceNode(createSpaceNotePayload("Original"), { x: 0, y: 0 }, "note");
  store.open({ id: "doc", kind: "document", spaceId: "space", nodeId: node.id }, node);
  const session = store.sessions.get("doc")!;
  session.state.title.value = "Draft";
  store.synchronize("doc", { ...node, data: { ...node.data, title: "External" } });
  expect(session.state.title.value).toBe("Draft");
  expect(session.node.value.data.title).toBe("Original");
  expect(session.error.value).toBe("conflict");
  store.synchronize("doc", undefined);
  expect(session.error.value).toBe("missing");
  expect(session.state.title.value).toBe("Draft");
});

it("reloads clean document content and title without marking them dirty", () => {
  const store = useDocumentSessionStore();
  const node = createSpaceNode(createSpaceNotePayload("Original"), { x: 0, y: 0 }, "note");
  store.open({ id: "doc", kind: "document", spaceId: "space", nodeId: node.id }, node);
  const session = store.sessions.get("doc")!;
  store.synchronize("doc", {
    ...node,
    data: {
      ...node.data,
      title: "Renamed",
      plainText: "Changed",
      tiptapContent: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Changed" }] }],
      },
    },
  });
  expect(session.state.title.value).toBe("Renamed");
  expect(session.contentVersion.value).toBe(1);
  expect(session.dirty.value).toBe(false);
});
