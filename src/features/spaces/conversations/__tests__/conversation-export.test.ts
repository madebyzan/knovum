import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, shallowRef } from "vue";

import type { Conversation } from "../../../../shared/contracts/generated/spaces/Conversation";
import type { ConversationMessage } from "../../../../shared/contracts/generated/spaces/ConversationMessage";
import { createConversationActions } from "../conversation-actions";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args: unknown) => Promise<unknown>>(),
  save: vi.fn<(options: unknown) => Promise<string | null>>(),
  error: vi.fn<(message: string) => void>(),
}));
vi.mock("../../../../foundation/ipc/invoke-command", () => ({ invokeCommand: mocks.invoke }));
vi.mock("../../../../foundation/desktop/dialogs", () => ({ saveDesktopFileDialog: mocks.save }));
vi.mock("../../../../shared/ui/toast", () => ({
  toast: { error: mocks.error, success: vi.fn<() => void>() },
}));

function actions() {
  const conversation: Conversation = {
    id: "conversation",
    spaceId: "space",
    branchId: "branch",
    title: "Research / Notes",
    updatedAt: 1,
  };
  return createConversationActions({
    selected: computed(() => conversation),
    messages: shallowRef<ConversationMessage[]>([]),
    loading: shallowRef(false),
    prompt: shallowRef(""),
    refresh: vi.fn<() => Promise<void>>(),
    select: vi.fn<() => Promise<void>>(),
    send: vi.fn<() => Promise<void>>(),
  });
}

beforeEach(() => {
  mocks.save.mockReset().mockResolvedValue("/exports/conversation.json");
  mocks.error.mockReset();
  mocks.invoke
    .mockReset()
    .mockImplementation(async (command) =>
      command === "plugin:spaces|list_conversation_branch_messages" ? [{ id: "message" }] : undefined,
    );
});

describe("conversation export", () => {
  it("writes through the authorized Rust export command", async () => {
    await actions().exportSelected();

    expect(mocks.save).toHaveBeenCalledWith({
      defaultPath: "Research - Notes.json",
      filters: [{ name: "JSON (.json)", extensions: ["json"] }],
    });
    expect(mocks.invoke).toHaveBeenCalledWith("plugin:spaces|export_text", {
      destinationPath: "/exports/conversation.json",
      text: '[\n  {\n    "id": "message"\n  }\n]\n',
    });
  });

  it("reports a write failure without leaving an unhandled rejection", async () => {
    mocks.invoke.mockImplementation(async (command) => {
      if (command === "plugin:spaces|list_conversation_branch_messages") return [];
      throw new Error("disk full");
    });

    await expect(actions().exportSelected()).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("disk full"));
  });
});
