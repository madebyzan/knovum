import { beforeEach, expect, it, vi } from "vitest";

const uploads = vi.hoisted(() => vi.fn<() => Promise<{ path: string; sourceRevision: string }[]>>());
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../conversations/conversation-uploads", () => ({ chooseConversationUploads: uploads }));
vi.mock("../canvas/workbench/editor-session", () => ({ getCanvasEditorSession: () => ({}) }));
vi.mock("../session/space-store", () => ({ useSpaceStore: () => ({}) }));
import { normalizeError } from "../../../foundation/errors/app-error";
import { useConversationAttachments } from "../conversations/use-conversation-attachments";

beforeEach(() => {
  uploads.mockReset();
});

it("rejects more than 32 attachments visibly and preserves the previous selection", async () => {
  const session = useConversationAttachments();
  uploads.mockResolvedValue([{ path: "/existing.txt", sourceRevision: "revision" }]);
  await session.chooseFiles(() => true);
  const existing = session.attachments.value;
  uploads.mockResolvedValue(
    Array.from({ length: 33 }, (_, index) => ({
      path: `/file-${index}.txt`,
      sourceRevision: "revision",
    })),
  );
  await session.chooseFiles(() => true);
  expect(session.attachmentError.value).toBe("spaces.conversation.attachments.limit");
  expect(session.attachments.value).toBe(existing);
  expect(session.pickingFiles.value).toBe(false);
});

it("selects the localized outcome by wire code even when the backend message changes", async () => {
  const session = useConversationAttachments();
  uploads.mockRejectedValue(
    normalizeError({
      code: "conversation_upload_unauthorized",
      message: "外部文件访问已拒绝",
    }),
  );
  await session.chooseFiles(() => true);
  expect(session.attachmentError.value).toBe("spaces.conversation.uploads.permissionError");
  expect(session.attachments.value).toEqual([]);
});

it("does not publish a late selection into a different conversation", async () => {
  const session = useConversationAttachments();
  uploads.mockResolvedValue([{ path: "/late.txt", sourceRevision: "revision" }]);
  await session.chooseFiles(() => false);
  expect(session.attachments.value).toEqual([]);
  expect(session.attachmentError.value).toBeUndefined();
  expect(session.pickingFiles.value).toBe(false);
});
