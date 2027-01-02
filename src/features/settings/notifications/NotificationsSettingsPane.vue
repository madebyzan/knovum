<script setup lang="ts">
import { BellRing, ExternalLink, ShieldCheck, TriangleAlert } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, onBeforeUnmount, onMounted, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import {
  getNotificationPermission,
  openNotificationSettings,
  requestNotificationPermission,
  sendTestNotification,
} from "../../../foundation/desktop/notifications";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { usePreferencesStore } from "../../../foundation/preferences/preferences-store";
import type { DesktopNotificationPermission } from "../../../shared/contracts/generated/core/DesktopNotificationPermission";
import { toast } from "../../../shared/ui/toast";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsHeaderActions from "../../../shared/ui/UiSettingsHeaderActions.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import UiSpinner from "../../../shared/ui/UiSpinner.vue";
import UiSwitch from "../../../shared/ui/UiSwitch.vue";
import PreferenceField from "../presentation/PreferenceField.vue";

const { t } = useI18n();
const preferences = usePreferencesStore();
const { backgroundTaskNotifications } = storeToRefs(preferences);

const permission = shallowRef<DesktopNotificationPermission>("granted");
const checkingPermission = shallowRef(false);
const requestingPermission = shallowRef(false);
const sendingTest = shallowRef(false);

const permissionDenied = computed(() => permission.value === "denied");
const permissionPending = computed(() => permission.value === "notDetermined");
const canSendTest = computed(
  () => !permissionDenied.value && !sendingTest.value && !requestingPermission.value,
);

async function refreshPermission() {
  if (checkingPermission.value) return;
  checkingPermission.value = true;
  try {
    permission.value = await getNotificationPermission();
  } catch {
    // Keep last known permission state if desktop query is unavailable.
  } finally {
    checkingPermission.value = false;
  }
}

async function handleRequestPermission() {
  if (requestingPermission.value) return;
  requestingPermission.value = true;
  try {
    permission.value = await requestNotificationPermission();
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    requestingPermission.value = false;
  }
}

async function update(enabled: boolean) {
  try {
    if (enabled && permission.value === "notDetermined") {
      permission.value = await requestNotificationPermission();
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
      permission.value = await requestNotificationPermission();
      if (permission.value !== "granted") return;
    }
    await sendTestNotification();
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
  <div class="space-y-6">
    <UiSettingsHeaderActions>
      <UiButton size="sm" variant="secondary" :disabled="!canSendTest" @click="handleSendTest">
        <UiSpinner v-if="sendingTest" size="sm" />
        <BellRing v-else class="size-3.5" />
        {{ t("settings.notifications.test.action") }}
      </UiButton>
    </UiSettingsHeaderActions>

    <div
      v-if="permissionPending"
      role="status"
      class="flex items-start justify-between gap-3 rounded-panel border border-stroke-default bg-surface-raised px-4 py-3"
    >
      <div class="flex min-w-0 items-start gap-2.5">
        <ShieldCheck class="mt-0.5 size-4 shrink-0 text-fg-accent" />
        <div class="min-w-0">
          <p class="text-body-sm font-medium text-fg-primary">
            {{ t("settings.notifications.permission.promptTitle") }}
          </p>
          <p class="mt-0.5 text-caption text-fg-secondary">
            {{ t("settings.notifications.permission.promptDescription") }}
          </p>
        </div>
      </div>
      <UiButton
        size="sm"
        variant="secondary"
        class="shrink-0"
        :disabled="requestingPermission"
        @click="handleRequestPermission"
      >
        {{ t("settings.notifications.permission.allow") }}
      </UiButton>
    </div>

    <div
      v-else-if="permissionDenied"
      role="status"
      class="flex items-start justify-between gap-3 rounded-panel border border-stroke-default bg-surface-warning-subtle px-4 py-3"
    >
      <div class="flex min-w-0 items-start gap-2.5">
        <TriangleAlert class="mt-0.5 size-4 shrink-0 text-fg-warning" />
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
    </UiSettingsSection>
  </div>
</template>
