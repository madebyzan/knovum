import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { toast } from "../../../shared/ui/toast";
import { useClipboardCopy } from "../use-clipboard-copy";

const writeDesktopClipboardText = vi.fn<(text: string) => Promise<void>>();
vi.mock("../clipboard", () => ({
  writeDesktopClipboardText: (text: string) => writeDesktopClipboardText(text),
}));
vi.mock("../../../shared/ui/toast", () => ({
  toast: { error: vi.fn<(title: string, options: { description: string }) => void>() },
}));

const i18n = createI18n({
  legacy: false,
  locale: "en",
  messages: { en: { common: { copy: "Copy" } } },
});

let clipboard: ReturnType<typeof useClipboardCopy>;

/** The composable needs an active component scope for its i18n injection and timer disposal. */
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  const probe = defineComponent({
    setup() {
      clipboard = useClipboardCopy();
      return () => null;
    },
  });
  mount(probe, { global: { plugins: [i18n] } });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useClipboardCopy", () => {
  it("writes through the desktop clipboard and clears the confirmed state after the flash", async () => {
    await expect(clipboard.copy("relation-repository.ts")).resolves.toBe(true);
    expect(writeDesktopClipboardText).toHaveBeenCalledWith("relation-repository.ts");
    expect(clipboard.copied.value).toBe(true);
    vi.advanceTimersByTime(1500);
    expect(clipboard.copied.value).toBe(false);
  });

  it("skips the clipboard for empty content so a copy is never reported for nothing", async () => {
    await expect(clipboard.copy("")).resolves.toBe(false);
    expect(writeDesktopClipboardText).not.toHaveBeenCalled();
    expect(clipboard.copied.value).toBe(false);
  });

  it("reports a clipboard failure instead of claiming the copy succeeded", async () => {
    writeDesktopClipboardText.mockRejectedValueOnce(new Error("clipboard unavailable"));
    await expect(clipboard.copy("secret", "Copy credential")).resolves.toBe(false);
    expect(clipboard.copied.value).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Copy credential", {
      description: "clipboard unavailable",
    });
  });

  it("names the shared copy label when the caller supplies no failure title", async () => {
    writeDesktopClipboardText.mockRejectedValueOnce("denied");
    await expect(clipboard.copy("text")).resolves.toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Copy", { description: "denied" });
  });
});
