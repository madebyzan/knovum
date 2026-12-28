<script setup lang="ts">
import { ExternalLink, LogIn, RefreshCw } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";

import { useCloudAccountStore } from "../../../foundation/cloud-account/cloud-account-store";
import {
  DEFAULT_CLOUD_SUPPORT_URL,
  openSafeExternalUrl,
} from "../../../foundation/cloud-account/cloud-presentation";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsHeaderActions from "../../../shared/ui/UiSettingsHeaderActions.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import CloudAccountProfile from "./presentation/CloudAccountProfile.vue";

const { t } = useI18n();
const cloudAccount = useCloudAccountStore();
const { snapshot, loading, loadError } = storeToRefs(cloudAccount);

function openWebSupport() {
  void openSafeExternalUrl(snapshot.value?.webSupportUrl ?? DEFAULT_CLOUD_SUPPORT_URL);
}

onMounted(() => void cloudAccount.ensureFresh());
</script>

<template>
  <div class="space-y-6">
    <UiSettingsHeaderActions>
      <UiButton size="sm" variant="ghost" @click="openWebSupport">
        <ExternalLink class="size-3.5" />
        {{ t("settings.account.supportLink") }}
      </UiButton>
      <UiButton size="sm" variant="ghost" :disabled="loading" @click="cloudAccount.refresh()">
        <RefreshCw class="size-3.5" :class="loading && 'animate-spin'" />
        {{ t("common.refresh") }}
      </UiButton>
    </UiSettingsHeaderActions>

    <p v-if="loadError" role="alert" class="text-caption text-fg-danger">
      {{ getErrorMessage(loadError) }}
    </p>

    <CloudAccountProfile v-if="snapshot?.signedIn && snapshot.user" :snapshot="snapshot" />

    <UiSettingsSection v-else id="settings-account-overview">
      <div class="flex flex-col items-start gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="min-w-0">
          <h2 class="text-body-lg font-medium text-fg-primary">
            {{ t("settings.account.auth.title") }}
          </h2>
          <p class="mt-0.5 max-w-md text-caption text-fg-secondary">
            {{ t("settings.account.auth.description") }}
          </p>
        </div>
        <UiButton
          size="md"
          variant="primary"
          data-testid="account-settings-signin"
          @click="cloudAccount.openAuthDialog()"
        >
          <LogIn class="size-3.5" />
          {{ t("settings.account.auth.continueInBrowser") }}
        </UiButton>
      </div>
    </UiSettingsSection>
  </div>
</template>
