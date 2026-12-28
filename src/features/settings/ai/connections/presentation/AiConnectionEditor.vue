<script setup lang="ts">
import { CheckCircle2, LogIn } from "@lucide/vue";
import { computed, reactive, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import {
  aiConnectionBaseUrlSchema,
  aiConnectionSettingsSchema,
} from "../../../../../foundation/ai/schema/models";
import { useCloudAccountStore } from "../../../../../foundation/cloud-account/cloud-account-store";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { ProviderId } from "../../../../../shared/contracts/generated/ai/ProviderId";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../../shared/ui/UiDialog.vue";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";
import { resolveProviderDescriptor } from "../../providers";
import {
  createAiConnectionDraft,
  finalizeAiConnectionDraft,
  type AiConnectionSecretChange,
  type AiConnectionSubmission,
} from "../draft";
import { providerOptions } from "../provider-options";
import AiConnectionCredentialField from "./AiConnectionCredentialField.vue";
import AiConnectionEndpointPresets from "./AiConnectionEndpointPresets.vue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  connection?: AiConnectionSettings | undefined;
  providers: readonly ProviderDescriptor[];
  busy: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{ save: [submission: AiConnectionSubmission]; dirty: [value: boolean] }>();
const { t, n } = useI18n();
const cloudAccount = useCloudAccountStore();

const firstProvider = props.connection
  ? resolveProviderDescriptor(props.providers, props.connection.provider)
  : props.providers[0]!;
const draft = reactive<AiConnectionSettings>(
  props.connection
    ? createAiConnectionDraft(props.connection)
    : {
        id: crypto.randomUUID(),
        name: firstProvider.displayName,
        provider: firstProvider.id,
        baseUrl: firstProvider.defaultBaseUrl,
        enabled: true,
        models: [],
      },
);
const attempted = shallowRef(false);
const secret = shallowRef<AiConnectionSecretChange>();
const provider = computed(() => resolveProviderDescriptor(props.providers, draft.provider));
const options = computed(() => providerOptions(props.providers));
const validUrl = computed(() => aiConnectionBaseUrlSchema.safeParse(draft.baseUrl).success);
const valid = computed(() => aiConnectionSettingsSchema.safeParse(draft).success && validUrl.value);
const initialName = draft.name.trim();
const initialBaseUrl = draft.baseUrl.trim();
const initialProvider = draft.provider;
const changed = computed(
  () =>
    secret.value === null ||
    Boolean(secret.value?.trim()) ||
    draft.name.trim() !== initialName ||
    draft.baseUrl.trim() !== initialBaseUrl ||
    draft.provider !== initialProvider,
);
watch(changed, (value) => emit("dirty", value), { immediate: true });

watch(
  () => provider.value.isManaged,
  (isManaged) => {
    if (isManaged) {
      secret.value = undefined;
      void cloudAccount.ensureLoaded();
    }
  },
  { immediate: true },
);

function selectProvider(providerId: ProviderId) {
  const previous = provider.value;
  const next = resolveProviderDescriptor(props.providers, providerId);
  if (draft.name === previous.displayName) draft.name = next.displayName;
  draft.provider = providerId;
  draft.baseUrl = next.defaultBaseUrl;
}

function openCloudSignIn() {
  cloudAccount.openAuthDialog();
}

function save() {
  if (props.connection && !changed.value) {
    open.value = false;
    return;
  }
  attempted.value = true;
  if (!valid.value || props.busy) return;
  emit("save", {
    connection: finalizeAiConnectionDraft(draft),
    secret: provider.value.isManaged
      ? undefined
      : typeof secret.value === "string"
        ? secret.value.trim() || undefined
        : secret.value,
  });
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="t(props.connection ? 'settings.ai.connections.edit' : 'settings.ai.connections.add')"
  >
    <fieldset :disabled="busy" class="min-w-0 border-0 p-0">
      <div class="grid gap-3">
        <div v-if="!props.connection" class="grid min-w-0 gap-1 text-caption text-fg-secondary">
          {{ t("settings.ai.connections.provider") }}
          <UiSelect
            :model-value="draft.provider"
            :label="t('settings.ai.connections.provider')"
            :options="options"
            @update:model-value="selectProvider($event)"
          />
        </div>
        <label class="grid min-w-0 gap-1 text-caption text-fg-secondary">
          {{ t("settings.ai.connections.name") }}
          <UiInput v-model="draft.name" />
          <span v-if="attempted && !draft.name.trim()" class="text-fg-danger">{{
            t("common.required")
          }}</span>
        </label>
        <AiConnectionEndpointPresets
          v-if="!provider.isManaged && provider.endpointPresets.length > 1"
          :presets="provider.endpointPresets"
          :base-url="draft.baseUrl"
          :disabled="busy"
          @select="draft.baseUrl = $event"
        />
        <label v-if="!provider.isManaged" class="grid min-w-0 gap-1 text-caption text-fg-secondary">
          {{ t("settings.ai.connections.baseUrl") }}
          <UiInput v-model="draft.baseUrl" />
          <span v-if="attempted && !validUrl" class="text-fg-danger">{{
            t("settings.ai.connections.invalidBaseUrl")
          }}</span>
        </label>

        <div
          v-if="provider.isManaged"
          data-testid="managed-cloud-auth-notice"
          class="rounded-control space-y-2.5 border border-stroke-divider bg-surface-panel px-3.5 py-3"
        >
          <template v-if="cloudAccount.signedIn && cloudAccount.user">
            <div class="flex items-center gap-2 text-caption font-medium text-fg-primary">
              <CheckCircle2 class="size-4 shrink-0 text-fg-success" />
              <span class="truncate">{{ cloudAccount.user.email }}</span>
            </div>
            <p class="text-caption text-fg-secondary">
              {{
                t("settings.account.managedProvider.connected", {
                  credits: n(cloudAccount.entitlements?.wallet.totalAvailableCredits ?? 0),
                })
              }}
            </p>
          </template>
          <template v-else>
            <p class="text-caption font-medium text-fg-primary">
              {{ t("settings.account.managedProvider.signInTitle") }}
            </p>
            <p class="text-caption text-fg-secondary">
              {{ t("settings.account.managedProvider.signInDescription") }}
            </p>
            <UiButton size="sm" variant="secondary" @click="openCloudSignIn">
              <LogIn class="size-3.5" />
              {{ t("settings.account.managedProvider.signInAction") }}
            </UiButton>
          </template>
        </div>

        <AiConnectionCredentialField
          v-else-if="!provider.isLocal"
          v-model="secret"
          :connection-id="draft.id"
          :existing="Boolean(props.connection)"
          :disabled="busy"
        />
      </div>
    </fieldset>
    <p v-if="props.error" class="mt-3 text-caption text-fg-danger" role="alert">{{ props.error }}</p>
    <template #footer>
      <UiButton variant="ghost" :disabled="busy" @click="open = false">{{ t("common.cancel") }}</UiButton>
      <UiButton variant="primary" :disabled="busy" @click="save">{{
        busy ? t("common.saving") : props.connection && !changed ? t("common.done") : t("common.save")
      }}</UiButton>
    </template>
  </UiDialog>
</template>
