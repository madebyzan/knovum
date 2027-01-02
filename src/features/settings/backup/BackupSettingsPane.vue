<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { logDesktopError as logError } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../../../foundation/errors/error-format";
import { isApplicationLeaveCancelled } from "../../../shared/contracts/application-leave";
import { toast } from "../../../shared/ui/toast";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import PreferenceField from "../presentation/PreferenceField.vue";
import { LOCALE_KEYS_BY_DATA_MAINTENANCE_OPERATION } from "./maintenance-locale";
import { useBackupOperations } from "./use-backup-operations";

const { t } = useI18n();
const operations = useBackupOperations();

async function perform(operation: "backup" | "restore") {
  try {
    await operations[operation]();
  } catch (error) {
    if (isApplicationLeaveCancelled(error)) return;
    toast.error(t(LOCALE_KEYS_BY_DATA_MAINTENANCE_OPERATION[operation].failed), {
      description: getErrorMessage(error),
    });
    void logError(`Data ${operation} admission failed: ${formatErrorDiagnostic(error)}`);
  }
}
</script>

<template>
  <div class="space-y-6" data-testid="backup-settings-pane">
    <p class="max-w-2xl text-body text-fg-secondary">{{ t("settings.backup.description") }}</p>
    <UiSettingsSection
      id="settings-backup"
      :title="t('settings.backup.backup.title')"
      :description="t('settings.backup.backup.description')"
    >
      <PreferenceField
        :label="t('settings.backup.backup.contents.title')"
        :description="t('settings.backup.backup.contents.description')"
      >
        <UiButton
          variant="primary"
          :disabled="Boolean(operations.busy.value) || operations.blockedByTasks.value"
          @click="perform('backup')"
          >{{ t("settings.backup.backup.action") }}</UiButton
        >
      </PreferenceField>
    </UiSettingsSection>
    <UiSettingsSection
      id="settings-restore"
      :title="t('settings.backup.restore.title')"
      :description="t('settings.backup.restore.description')"
    >
      <PreferenceField
        :label="t('settings.backup.restore.credentials.title')"
        :description="t('settings.backup.restore.credentials.description')"
      >
        <UiButton
          variant="dangerSubtle"
          :disabled="Boolean(operations.busy.value) || operations.blockedByTasks.value"
          @click="perform('restore')"
          >{{ t("settings.backup.restore.action") }}</UiButton
        >
      </PreferenceField>
    </UiSettingsSection>
  </div>
</template>
