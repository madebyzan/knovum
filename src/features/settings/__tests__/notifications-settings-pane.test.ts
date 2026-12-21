import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { i18n } from "../../../foundation/i18n/instance";
import { usePreferencesStore } from "../../../foundation/preferences/preferences-store";
import type { NotificationPermissionStatus } from "../../../shared/contracts/generated/core/NotificationPermissionStatus";
import NotificationsSettingsPane from "../notifications/NotificationsSettingsPane.vue";

const mocks = vi.hoisted(() => ({
  getPermission: vi.fn<() => Promise<NotificationPermissionStatus>>(),
  requestPermission: vi.fn<() => Promise<NotificationPermissionStatus>>(),
  sendTest: vi.fn<() => Promise<void>>(),
  openSettings: vi.fn<() => Promise<void>>(),
  toastSuccess: vi.fn<(message: string) => void>(),
  toastError: vi.fn<(message: string) => void>(),
}));

vi.mock("../../../foundation/desktop/task-notifications", () => ({
  getTaskNotificationPermission: mocks.getPermission,
  requestTaskNotificationPermission: mocks.requestPermission,
  sendTestTaskNotification: mocks.sendTest,
  openNotificationSettings: mocks.openSettings,
}));

vi.mock("vue-sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));

describe("NotificationsSettingsPane", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    i18n.global.locale.value = "en";
    mocks.getPermission.mockReset().mockResolvedValue("granted");
    mocks.requestPermission.mockReset().mockResolvedValue("granted");
    mocks.sendTest.mockReset().mockResolvedValue();
    mocks.openSettings.mockReset().mockResolvedValue();
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
  });

  it("requests OS permission when enabling and sends a test notification when granted", async () => {
    const preferences = usePreferencesStore();
    preferences.backgroundTaskNotifications = false;
    const setSpy = vi
      .spyOn(preferences, "setBackgroundTaskNotifications")
      .mockImplementation(async (enabled) => {
        preferences.backgroundTaskNotifications = enabled;
      });

    const wrapper = mount(NotificationsSettingsPane, { global: { plugins: [i18n] } });
    await flushPromises();

    expect(mocks.getPermission).toHaveBeenCalledOnce();
    await wrapper.get('button[role="switch"]').trigger("click");
    await flushPromises();

    expect(mocks.requestPermission).toHaveBeenCalledOnce();
    expect(setSpy).toHaveBeenCalledWith(true);

    const testButton = wrapper.findAll("button").find((button) => button.text().includes("Send test"));
    expect(testButton).toBeDefined();
    await testButton!.trigger("click");
    await flushPromises();

    expect(mocks.sendTest).toHaveBeenCalledOnce();
    expect(mocks.toastSuccess).toHaveBeenCalledOnce();
  });

  it("shows denied guidance with System Settings link and disables test notification when OS permission is denied", async () => {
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

    const testButton = wrapper.findAll("button").find((button) => button.text().includes("Send test"));
    expect(testButton?.attributes("disabled")).toBeDefined();
  });
});
