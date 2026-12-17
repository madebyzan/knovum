import { expect, it, onTestFinished, vi } from "vitest";

import { activateTestEditor, createTestSessionContext } from "../../__tests__/support/session-context";
import { registerSpaceSessionParticipant } from "../../session/session-participants";
import { openSpaceCanvas } from "../../session/workbench-navigation-actions";

vi.mock("@tauri-apps/plugin-log", () => ({
  error: vi.fn<(message: string) => Promise<void>>().mockResolvedValue(),
}));

it.each(["saved", "failed"])(
  "returns to canvas immediately on Frame 0 while flushing its session in the background (%s)",
  async (outcome) => {
    const context = createTestSessionContext();
    const tab = activateTestEditor(context, "document", "note");
    const failure = new Error("disk full");
    const persist = vi.fn<() => Promise<void>>();
    if (outcome === "saved") persist.mockResolvedValue();
    else persist.mockRejectedValue(failure);
    onTestFinished(
      registerSpaceSessionParticipant({
        editorOwner: { spaceId: tab.spaceId, tabId: tab.id },
        commit: persist,
      }),
    );
    await expect(openSpaceCanvas(context)).resolves.toBe(true);
    expect(context.surface.value.kind).toBe("canvas");
    expect(persist).toHaveBeenCalledOnce();
    expect(context.editorTabs.value).toHaveLength(1);
  },
);
