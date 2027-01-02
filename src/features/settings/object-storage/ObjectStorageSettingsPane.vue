<script setup lang="ts">
import { Activity } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useCloudAccountStore } from "../../../foundation/cloud-account/cloud-account-store";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { toast } from "../../../shared/ui/toast";
import UiBadge from "../../../shared/ui/UiBadge.vue";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiInput from "../../../shared/ui/UiInput.vue";
import UiSettingsHeaderActions from "../../../shared/ui/UiSettingsHeaderActions.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import UiSpinner from "../../../shared/ui/UiSpinner.vue";
import PreferenceField from "../presentation/PreferenceField.vue";
import SecretPreferenceField from "../presentation/SecretPreferenceField.vue";
import {
  OBJECT_STORAGE_ACCESS_KEY_ID,
  OBJECT_STORAGE_SECRET_ACCESS_KEY,
} from "./store/object-storage-settings";
import { useObjectStorageEditing } from "./use-object-storage-editing";

const { t } = useI18n();
const form = useObjectStorageEditing();
const cloudAccount = useCloudAccountStore();

const activeHostStatusKey = computed(() => {
  if (form.canTest.value) return "settings.objectStorage.status.custom";
  if (cloudAccount.signedIn) return "settings.objectStorage.status.cloud";
  return null;
});

const fieldMessages = computed(() => {
  const messages: Record<string, string> = {};
  for (const [field, issueMessage] of Object.entries(form.fieldErrors.value)) {
    if (issueMessage) messages[field] = t(issueMessage);
  }
  return messages;
});

const connectionFields = computed(
  () =>
    [
      {
        key: "endpoint",
        labelKey: "settings.objectStorage.connection.endpoint.label",
        descriptionKey: "settings.objectStorage.connection.endpoint.description",
        placeholder: t("settings.objectStorage.connection.endpoint.placeholder"),
      },
      {
        key: "region",
        labelKey: "settings.objectStorage.connection.region.label",
        descriptionKey: "settings.objectStorage.connection.region.description",
        placeholder: t("settings.objectStorage.connection.region.placeholder"),
      },
      {
        key: "bucket",
        labelKey: "settings.objectStorage.connection.bucket.label",
        descriptionKey: "settings.objectStorage.connection.bucket.description",
        placeholder: "knovum-media",
      },
      {
        key: "publicBaseUrl",
        labelKey: "settings.objectStorage.connection.publicBaseUrl.label",
        descriptionKey: "settings.objectStorage.connection.publicBaseUrl.description",
        placeholder: "https://cdn.example.com",
      },
    ] as const,
);

async function test() {
  try {
    await form.test();
    toast.success(t("settings.objectStorage.actions.testSuccess"));
  } catch (error) {
    toast.error(`${t("settings.objectStorage.actions.testFailed")}: ${getErrorMessage(error)}`);
  }
}
async function reset() {
  try {
    await form.reset();
  } catch (error) {
    toast.error(getErrorMessage(error));
  }
}
</script>

<template>
  <div class="space-y-6" data-testid="object-storage-settings-pane">
    <UiSettingsHeaderActions>
      <UiBadge v-if="activeHostStatusKey" variant="neutral">
        {{ t(activeHostStatusKey) }}
      </UiBadge>
      <UiButton
        v-if="form.hasCustomConfig.value"
        size="sm"
        variant="ghost"
        :disabled="form.busy.value"
        @click="reset"
      >
        {{ t("common.reset") }}
      </UiButton>
      <UiButton
        size="sm"
        variant="secondary"
        :disabled="form.busy.value || !form.canTest.value"
        @click="test"
      >
        <UiSpinner v-if="form.testing.value" size="sm" />
        <Activity v-else class="size-3.5" />
        {{
          form.testing.value
            ? t("settings.objectStorage.status.testing")
            : t("settings.objectStorage.actions.test")
        }}
      </UiButton>
    </UiSettingsHeaderActions>

    <p class="max-w-2xl text-body text-fg-secondary">
      {{ t("settings.objectStorage.description") }}
    </p>

    <UiSettingsSection
      id="settings-object-storage-connection"
      :title="t('settings.objectStorage.connection.title')"
      :description="t('settings.objectStorage.connection.description')"
    >
      <PreferenceField
        v-for="field in connectionFields"
        :key="field.key"
        :label="t(field.labelKey)"
        :description="t(field.descriptionKey)"
      >
        <div class="flex flex-col items-end gap-1">
          <UiInput
            v-model="form.draft.value[field.key]"
            class="w-96"
            :class="fieldMessages[field.key] ? 'border-stroke-danger focus:border-stroke-danger' : ''"
            :disabled="form.busy.value"
            :placeholder="field.placeholder"
            :aria-label="t(field.labelKey)"
            @blur="form.saveField(field.key)"
            @commit="form.saveField(field.key)"
          />
          <span v-if="fieldMessages[field.key]" class="text-caption-sm text-fg-danger">
            {{ fieldMessages[field.key] }}
          </span>
        </div>
      </PreferenceField>
    </UiSettingsSection>

    <p v-if="form.loadError.value" class="text-caption text-fg-danger" role="alert">
      {{ t("settings.objectStorage.actions.loadFailed") }}: {{ form.loadError.value }}
    </p>

    <UiSettingsSection
      id="settings-object-storage-credentials"
      :key="form.resetVersion.value"
      :title="t('settings.objectStorage.credentials.title')"
      :description="t('settings.objectStorage.credentials.description')"
    >
      <SecretPreferenceField
        :label="t('settings.objectStorage.credentials.accessKeyId')"
        :secret-key="OBJECT_STORAGE_ACCESS_KEY_ID"
        :disabled="form.busy.value"
        @change="form.handleSecretChange('accessKeyId', $event)"
      />
      <SecretPreferenceField
        :label="t('settings.objectStorage.credentials.secretAccessKey')"
        :secret-key="OBJECT_STORAGE_SECRET_ACCESS_KEY"
        :disabled="form.busy.value"
        @change="form.handleSecretChange('secretAccessKey', $event)"
      />
    </UiSettingsSection>
  </div>
</template>
