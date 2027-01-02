import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { i18n } from "../../../foundation/i18n/instance";
import { usePreferencesStore } from "../../../foundation/preferences/preferences-store";
import type { DesktopNotificationPermission } from "../../../shared/contracts/generated/core/DesktopNotificationPermission";
import NotificationsSettingsPane from "../notifications/NotificationsSettingsPane.vue";

const mocks = vi.hoisted(() => ({
  getPermission: vi.fn<() => Promise<DesktopNotificationPermission>>(),
  requestPermission: vi.fn<() => Promise<DesktopNotificationPermission>>(),
  sendTest: vi.fn<() => Promise<void>>(),
  openSettings: vi.fn<() => Promise<void>>(),
  toastSuccess: vi.fn<(message: string) => void>(),
  toastError: vi.fn<(message: string) => void>(),
}));

vi.mock("../../../foundation/desktop/notifications", () => ({
  getNotificationPermission: mocks.getPermission,
  requestNotificationPermission: mocks.requestPermission,
  sendTestNotification: mocks.sendTest,
  openNotificationSettings: mocks.openSettings,
}));

vi.mock("../../../shared/ui/toast", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));

describe("NotificationsSettingsPane", () => {
  let headerActions: HTMLDivElement;

  beforeEach(() => {
    setActivePinia(createPinia());
    i18n.global.locale.value = "en";
    headerActions = document.createElement("div");
    headerActions.id = "settings-header-actions";
    document.body.append(headerActions);
    mocks.getPermission.mockReset().mockResolvedValue("granted");
    mocks.requestPermission.mockReset().mockResolvedValue("granted");
    mocks.sendTest.mockReset().mockResolvedValue();
    mocks.openSettings.mockReset().mockResolvedValue();
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
  });

  afterEach(() => {
    headerActions.remove();
  });

  it("prompts for OS permission when not determined and sends a test notification from the header action", async () => {
    mocks.getPermission.mockResolvedValue("notDetermined");
    const preferences = usePreferencesStore();
    preferences.backgroundTaskNotifications = true;

    const wrapper = mount(NotificationsSettingsPane, { global: { plugins: [i18n] } });
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toContain("Permission needed");
    const allowButton = wrapper
      .findAll("button")
      .find((button) => button.text().includes("Allow notifications"));
    expect(allowButton).toBeDefined();
    await allowButton!.trigger("click");
    await flushPromises();

    expect(mocks.requestPermission).toHaveBeenCalledOnce();

    const testButton = headerActions.querySelector("button");
    expect(testButton?.textContent).toContain("Send test notification");
    testButton!.click();
    await flushPromises();

    expect(mocks.sendTest).toHaveBeenCalledOnce();
    expect(mocks.toastSuccess).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("shows denied guidance with System Settings link and disables the header test action when OS permission is denied", async () => {
    mocks.getPermission.mockResolvedValue("denied");
    const preferences = usePreferencesStore();
    preferences.backgroundTaskNotifications = true;

    const wrapper = mount(NotificationsSettingsPane, { global: { plugins: [i18n] } });
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toContain("blocked by your system");
    const openSettingsButton = wrapper
      .findAll("button")
      .find((button) => button.text().includes("Open System Settings"));
    expect(openSettingsButton).toBeDefined();
    await openSettingsButton!.trigger("click");
    await flushPromises();
    expect(mocks.openSettings).toHaveBeenCalledOnce();

    const testButton = headerActions.querySelector("button");
    expect(testButton?.hasAttribute("disabled")).toBe(true);
    wrapper.unmount();
  });
});
