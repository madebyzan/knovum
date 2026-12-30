import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import { deferred } from "../../../shared/__tests__/support/deferred";

const mocks = vi.hoisted(() => ({
  listenQuickCaptureOpened: vi.fn<() => Promise<() => void>>(),
  listenQuickCaptureMenuCommand: vi.fn<() => Promise<() => void>>(),
  listDestinations: vi.fn<() => Promise<unknown[]>>(),
  hideQuickCaptureWindow: vi.fn<() => Promise<void>>(),
  openCapturedNodeInMain: vi.fn<() => Promise<void>>(),
  resizeQuickCaptureWindow: vi.fn<() => Promise<void>>(),
  startQuickCaptureWindowDragging: vi.fn<() => Promise<void>>(),
  syncQuickCaptureAppearance: vi.fn<() => Promise<void>>(),
  logDesktopError: vi.fn<(message: string) => Promise<void>>(),
  readClipboardSnapshot: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../quick-capture-ipc", () => ({
  listenQuickCaptureOpened: mocks.listenQuickCaptureOpened,
  listenQuickCaptureMenuCommand: mocks.listenQuickCaptureMenuCommand,
  listDestinations: mocks.listDestinations,
  hideQuickCaptureWindow: mocks.hideQuickCaptureWindow,
  openCapturedNodeInMain: mocks.openCapturedNodeInMain,
  resizeQuickCaptureWindow: mocks.resizeQuickCaptureWindow,
  startQuickCaptureWindowDragging: mocks.startQuickCaptureWindowDragging,
  readClipboardSnapshot: mocks.readClipboardSnapshot,
  findQuickCaptureDuplicates: vi.fn<() => Promise<unknown[]>>().mockResolvedValue([]),
  suggestQuickCaptureDestination: vi.fn<() => Promise<null>>().mockResolvedValue(null),
}));

vi.mock("../quick-capture-appearance", () => ({
  syncQuickCaptureAppearance: mocks.syncQuickCaptureAppearance,
}));

vi.mock("../../../foundation/desktop/logger", () => ({
  logDesktopError: mocks.logDesktopError,
}));

import { useQuickCaptureSession } from "../use-quick-capture-session";

describe("useQuickCaptureSession lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listDestinations.mockResolvedValue([]);
    mocks.syncQuickCaptureAppearance.mockResolvedValue(undefined);
    mocks.logDesktopError.mockResolvedValue(undefined);
    mocks.readClipboardSnapshot.mockResolvedValue(null);
  });

  it("unlistens and skips refreshOnOpen when unmounted before listener promises resolve", async () => {
    const openedDeferred = deferred<() => void>();
    const menuDeferred = deferred<() => void>();
    const unlistenOpened = vi.fn<() => void>();
    const unlistenMenu = vi.fn<() => void>();
    const focusInput = vi.fn<() => void>();

    mocks.listenQuickCaptureOpened.mockReturnValue(openedDeferred.promise);
    mocks.listenQuickCaptureMenuCommand.mockReturnValue(menuDeferred.promise);

    const Host = defineComponent({
      setup() {
        useQuickCaptureSession(focusInput);
        return () => null;
      },
    });

    const wrapper = mount(Host);
    wrapper.unmount();

    openedDeferred.resolve(unlistenOpened);
    menuDeferred.resolve(unlistenMenu);
    await flushPromises();

    expect(unlistenOpened).toHaveBeenCalledTimes(1);
    expect(unlistenMenu).toHaveBeenCalledTimes(1);
    expect(focusInput).not.toHaveBeenCalled();
    expect(mocks.listDestinations).not.toHaveBeenCalled();
  });

  it("does not leak the first listener when the second listener fails to register", async () => {
    const unlistenOpened = vi.fn<() => void>();
    mocks.listenQuickCaptureOpened.mockResolvedValue(unlistenOpened);
    mocks.listenQuickCaptureMenuCommand.mockRejectedValue(new Error("menu listener unavailable"));

    const Host = defineComponent({
      setup() {
        useQuickCaptureSession(() => {});
        return () => null;
      },
    });

    const wrapper = mount(Host);
    await flushPromises();

    expect(mocks.logDesktopError).toHaveBeenCalledWith(expect.stringContaining("menu listener unavailable"));

    wrapper.unmount();
    expect(unlistenOpened).toHaveBeenCalledTimes(1);
  });
});
