<script setup lang="ts">
import { ChevronRight, ExternalLink } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { useCloudAccountStore } from "../foundation/cloud-account/cloud-account-store";
import { CLOUD_WEB_HOST } from "../foundation/cloud-account/cloud-presentation";
import { getErrorMessage } from "../foundation/errors/error-format";
import UiButton from "../shared/ui/UiButton.vue";
import UiDialog from "../shared/ui/UiDialog.vue";
import UiInput from "../shared/ui/UiInput.vue";
import UiSpinner from "../shared/ui/UiSpinner.vue";

const { t } = useI18n();
const cloudAccount = useCloudAccountStore();
const { authDialogOpen, browserAuthStarting, browserAuthError } = storeToRefs(cloudAccount);

const manualCodeExpanded = shallowRef(false);
const manualCode = shallowRef("");
const completingCode = shallowRef(false);
const codeError = shallowRef("");
let waitingForSignIn = false;

watch(authDialogOpen, (open) => {
  if (open) {
    waitingForSignIn = !cloudAccount.signedIn;
    return;
  }
  manualCodeExpanded.value = false;
  manualCode.value = "";
  codeError.value = "";
  if (waitingForSignIn && cloudAccount.signedIn) {
    waitingForSignIn = false;
    toast.success(t("settings.account.auth.signedInToast"));
  } else {
    waitingForSignIn = false;
  }
});

async function reopenBrowser() {
  codeError.value = "";
  await cloudAccount.startBrowserSignIn();
}

async function submitManualCode() {
  const trimmed = manualCode.value.trim();
  if (!trimmed || completingCode.value) return;
  completingCode.value = true;
  codeError.value = "";
  try {
    await cloudAccount.finishManualCode(trimmed);
    manualCode.value = "";
  } catch (cause) {
    codeError.value = getErrorMessage(cause);
  } finally {
    completingCode.value = false;
  }
}
</script>

<template>
  <UiDialog
    v-model:open="authDialogOpen"
    class="max-w-[440px]"
    :title="t('settings.account.auth.browserWaitingTitle')"
    :description="t('settings.account.auth.browserWaiting')"
  >
    <div class="space-y-3" data-testid="cloud-auth-dialog">
      <div
        class="flex items-center justify-between gap-3 rounded-lg border border-stroke-divider bg-surface-muted/60 px-3 py-2.5"
      >
        <div class="flex min-w-0 items-center gap-2">
          <UiSpinner class="size-3.5 shrink-0 text-fg-accent" />
          <span class="truncate text-caption text-fg-secondary">
            {{ t("settings.account.auth.browserProvidersHint") }}
          </span>
        </div>
        <span class="shrink-0 font-mono text-caption-sm text-fg-tertiary">{{ CLOUD_WEB_HOST }}</span>
      </div>

      <p
        v-if="browserAuthError || codeError"
        role="alert"
        class="rounded-md bg-surface-danger-subtle px-3 py-2 text-caption text-fg-danger"
      >
        {{ codeError || browserAuthError }}
      </p>

      <div>
        <button
          type="button"
          class="inline-flex items-center gap-1 text-caption text-fg-tertiary transition-colors hover:text-fg-primary"
          @click="manualCodeExpanded = !manualCodeExpanded"
        >
          <ChevronRight class="size-3.5 transition-transform" :class="manualCodeExpanded && 'rotate-90'" />
          <span>{{ t("settings.account.auth.manualCodeToggle") }}</span>
        </button>

        <form
          v-if="manualCodeExpanded"
          class="mt-2 flex items-center gap-2"
          @submit.prevent="submitManualCode"
        >
          <UiInput
            v-model="manualCode"
            class="min-w-0 flex-1 font-mono text-caption"
            :placeholder="t('settings.account.auth.pasteCodePlaceholder')"
            :disabled="completingCode"
          />
          <UiButton
            type="submit"
            size="sm"
            variant="secondary"
            :disabled="!manualCode.trim() || completingCode"
          >
            {{ t("settings.account.auth.completeCode") }}
          </UiButton>
        </form>
      </div>
    </div>

    <template #footer>
      <UiButton variant="ghost" @click="cloudAccount.closeAuthDialog()">
        {{ t("common.cancel") }}
      </UiButton>
      <UiButton
        variant="primary"
        :disabled="browserAuthStarting"
        data-testid="cloud-auth-browser-button"
        @click="reopenBrowser"
      >
        <ExternalLink class="size-3.5" />
        {{ t("settings.account.auth.reopenBrowser") }}
      </UiButton>
    </template>
  </UiDialog>
</template>
