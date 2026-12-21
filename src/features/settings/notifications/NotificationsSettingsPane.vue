<script setup lang="ts">
import { AlertTriangle, BellRing, ExternalLink } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, onBeforeUnmount, onMounted, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import {
  getTaskNotificationPermission,
  openNotificationSettings,
  requestTaskNotificationPermission,
  sendTestTaskNotification,
} from "../../../foundation/desktop/task-notifications";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { usePreferencesStore } from "../../../foundation/preferences/preferences-store";
import type { NotificationPermissionStatus } from "../../../shared/contracts/generated/core/NotificationPermissionStatus";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import UiSwitch from "../../../shared/ui/UiSwitch.vue";
import PreferenceField from "../presentation/PreferenceField.vue";

const { t } = useI18n();
const preferences = usePreferencesStore();
const { backgroundTaskNotifications } = storeToRefs(preferences);

const permission = shallowRef<NotificationPermissionStatus>("granted");
const checkingPermission = shallowRef(false);
const sendingTest = shallowRef(false);

const permissionDenied = computed(() => permission.value === "denied");
const canSendTest = computed(
  () => backgroundTaskNotifications.value && !permissionDenied.value && !sendingTest.value,
);

async function refreshPermission() {
  if (checkingPermission.value) return;
  checkingPermission.value = true;
  try {
    permission.value = await getTaskNotificationPermission();
  } catch {
    // Keep last known permission state if desktop query is unavailable.
  } finally {
    checkingPermission.value = false;
  }
}

async function update(enabled: boolean) {
  try {
    if (enabled) {
      permission.value = await requestTaskNotificationPermission();
    }
    await preferences.setBackgroundTaskNotifications(enabled);
  } catch (error) {
    toast.error(`${t("settings.notifications.saveFailed")}: ${getErrorMessage(error)}`);
  }
}

async function handleSendTest() {
  if (sendingTest.value) return;
  sendingTest.value = true;
  try {
    if (permission.value === "notDetermined") {
      permission.value = await requestTaskNotificationPermission();
      if (permission.value === "denied") return;
    }
    await sendTestTaskNotification();
    toast.success(t("settings.notifications.test.sent"));
  } catch (error) {
    toast.error(`${t("settings.notifications.test.failed")}: ${getErrorMessage(error)}`);
    await refreshPermission();
  } finally {
    sendingTest.value = false;
  }
}

async function handleOpenSystemSettings() {
  try {
    await openNotificationSettings();
  } catch (error) {
    toast.error(getErrorMessage(error));
  }
}

function handleWindowFocus() {
  void refreshPermission();
}

onMounted(() => {
  void refreshPermission();
  window.addEventListener("focus", handleWindowFocus);
});

onBeforeUnmount(() => {
  window.removeEventListener("focus", handleWindowFocus);
});
</script>

<template>
  <UiSettingsSection :description="t('settings.notifications.description')">
    <PreferenceField
      id="settings-background-task-notifications"
      tabindex="-1"
      :label="t('settings.notifications.backgroundTasks.label')"
      :description="t('settings.notifications.backgroundTasks.description')"
    >
      <UiSwitch
        :model-value="backgroundTaskNotifications"
        :label="t('settings.notifications.backgroundTasks.label')"
        @update:model-value="update"
      />
    </PreferenceField>

    <div
      v-if="backgroundTaskNotifications && permissionDenied"
      role="status"
      class="flex items-start justify-between gap-3 rounded-lg border border-stroke-default bg-surface-warning-subtle px-3 py-2.5"
    >
      <div class="flex min-w-0 items-start gap-2.5">
        <AlertTriangle class="mt-0.5 size-4 shrink-0 text-fg-warning" />
        <div class="min-w-0">
          <p class="text-body-sm font-medium text-fg-primary">
            {{ t("settings.notifications.permission.deniedTitle") }}
          </p>
          <p class="mt-0.5 text-caption text-fg-secondary">
            {{ t("settings.notifications.permission.deniedDescription") }}
          </p>
        </div>
      </div>
      <UiButton size="sm" variant="secondary" class="shrink-0" @click="handleOpenSystemSettings">
        <ExternalLink class="size-3.5" />
        {{ t("settings.notifications.permission.openSettings") }}
      </UiButton>
    </div>

    <PreferenceField
      v-if="backgroundTaskNotifications"
      id="settings-background-task-notifications-test"
      :label="t('settings.notifications.test.label')"
      :description="t('settings.notifications.test.description')"
    >
      <UiButton size="sm" variant="secondary" :disabled="!canSendTest" @click="handleSendTest">
        <BellRing class="size-3.5" />
        {{ t("settings.notifications.test.action") }}
      </UiButton>
    </PreferenceField>
  </UiSettingsSection>
</template>
