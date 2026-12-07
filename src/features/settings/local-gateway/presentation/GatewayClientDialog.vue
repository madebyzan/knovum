<script setup lang="ts">
import { isEqual } from "es-toolkit";
import { TabsRoot, useId } from "reka-ui";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { CreateGatewayClientRequest } from "../../../../shared/contracts/generated/settings/CreateGatewayClientRequest";
import type { GatewayAccessLevel } from "../../../../shared/contracts/generated/settings/GatewayAccessLevel";
import type { GatewayClient } from "../../../../shared/contracts/generated/settings/GatewayClient";
import type { GatewayClientSurface } from "../../../../shared/contracts/generated/settings/GatewayClientSurface";
import type { IssuedGatewayClient } from "../../../../shared/contracts/generated/settings/IssuedGatewayClient";
import type { UpdateGatewayClientRequest } from "../../../../shared/contracts/generated/settings/UpdateGatewayClientRequest";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiSegmentedTabs from "../../../../shared/ui/UiSegmentedTabs.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import { GATEWAY_TOKEN_PLACEHOLDER } from "../gateway-connection-guide";
import {
  buildGatewayAccessLevelOptions,
  buildGatewaySurfaceOptions,
  GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS,
  GATEWAY_SURFACE_DESCRIPTION_KEYS,
  GATEWAY_SURFACE_LABEL_KEYS,
} from "../local-gateway-labels";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import { MAX_CLIENT_NAME_LENGTH, validateClientName, validateSpaceScope } from "../local-gateway-validation";
import GatewaySnippetsPanel from "./GatewaySnippetsPanel.vue";
import GatewayTokenRevealPanel from "./GatewayTokenRevealPanel.vue";
import SpaceScopePicker from "./SpaceScopePicker.vue";

const open = defineModel<boolean>("open", { required: true });

const props = defineProps<{
  editingClient: GatewayClient | null;
  issuedClient: IssuedGatewayClient | null;
  snippetsClient: GatewayClient | null;
  spaces: readonly GatewaySpaceOption[];
  mcpUrl: string;
  bridgeUrl: string;
  gatewayRunning: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  create: [request: CreateGatewayClientRequest];
  update: [request: UpdateGatewayClientRequest];
}>();

const { t } = useI18n();
const nameInputId = useId();
const accessSelectId = useId();
const nameInputRef = useTemplateRef<{ focus: () => void }>("nameInput");

const nameDraft = ref("");
const surfaceDraft = ref<GatewayClientSurface>("external_mcp");
const accessLevelDraft = ref<GatewayAccessLevel>("capture");
const allowedSpaceIdsDraft = ref<string[] | null>(null);
const attempted = ref(false);

watch(
  () => [open.value, props.editingClient] as const,
  async ([isOpen, client]) => {
    if (!isOpen) return;
    attempted.value = false;
    if (client) {
      nameDraft.value = client.name;
      surfaceDraft.value = client.surface;
      accessLevelDraft.value = client.accessLevel;
      allowedSpaceIdsDraft.value = client.allowedSpaceIds ? [...client.allowedSpaceIds] : null;
    } else {
      nameDraft.value = "";
      surfaceDraft.value = "external_mcp";
      accessLevelDraft.value = "capture";
      allowedSpaceIdsDraft.value = null;
      await nextTick();
      if (!props.issuedClient && !props.snippetsClient) nameInputRef.value?.focus();
    }
  },
  { immediate: true },
);

const surfaceTabs = computed(() =>
  buildGatewaySurfaceOptions(t).map((option) => ({
    value: option.value,
    label: option.label,
    disabled: props.busy,
    testId: `gateway-surface-${option.value}`,
  })),
);
const accessLevelOptions = computed(() => buildGatewayAccessLevelOptions(t));
const nameErrorKey = computed(() => validateClientName(nameDraft.value));
const scopeErrorKey = computed(() => validateSpaceScope(allowedSpaceIdsDraft.value));

const isDirty = computed(() => {
  if (!props.editingClient) return true;
  const orig = props.editingClient;
  const nextScope = allowedSpaceIdsDraft.value ? [...allowedSpaceIdsDraft.value].toSorted() : null;
  const origScope = orig.allowedSpaceIds ? [...orig.allowedSpaceIds].toSorted() : null;
  return (
    nameDraft.value.trim() !== orig.name ||
    accessLevelDraft.value !== orig.accessLevel ||
    !isEqual(nextScope, origScope)
  );
});

const isCodeView = computed(() => Boolean(props.issuedClient || props.snippetsClient));

const dialogTitle = computed(() => {
  if (props.issuedClient) return t("settings.localGateway.tokenReveal.title");
  if (props.snippetsClient) return t("settings.localGateway.snippets.dialogTitle");
  return props.editingClient
    ? t("settings.localGateway.clientDialog.editTitle")
    : t("settings.localGateway.clientDialog.createTitle");
});

const dialogDescription = computed(() => {
  if (props.issuedClient) {
    return t("settings.localGateway.tokenReveal.description", { name: props.issuedClient.client.name });
  }
  if (props.snippetsClient) {
    return t("settings.localGateway.snippets.dialogDescription", {
      name: props.snippetsClient.name,
      prefix: props.snippetsClient.tokenPrefix,
    });
  }
  return t("settings.localGateway.clientDialog.description");
});

function submit() {
  attempted.value = true;
  if (nameErrorKey.value) {
    nameInputRef.value?.focus();
    return;
  }
  if (scopeErrorKey.value || !isDirty.value) return;
  const trimmedName = nameDraft.value.trim();
  const scope = allowedSpaceIdsDraft.value ? [...allowedSpaceIdsDraft.value] : null;
  if (props.editingClient) {
    emit("update", {
      clientId: props.editingClient.id,
      name: trimmedName,
      accessLevel: accessLevelDraft.value,
      allowedSpaceIds: scope,
      enabled: props.editingClient.enabled,
    });
    return;
  }
  emit("create", {
    name: trimmedName,
    surface: surfaceDraft.value,
    accessLevel: accessLevelDraft.value,
    allowedSpaceIds: scope,
  });
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    :class="isCodeView ? 'max-w-[540px]' : 'max-w-[460px]'"
    :title="dialogTitle"
    :description="dialogDescription"
  >
    <GatewayTokenRevealPanel
      v-if="issuedClient"
      :issued="issuedClient"
      :mcp-url="mcpUrl"
      :bridge-url="bridgeUrl"
      :gateway-running="gatewayRunning"
    />

    <GatewaySnippetsPanel
      v-else-if="snippetsClient"
      data-testid="gateway-existing-snippets"
      :surface="snippetsClient.surface"
      :token="GATEWAY_TOKEN_PLACEHOLDER"
      :mcp-url="mcpUrl"
      :bridge-url="bridgeUrl"
      :gateway-running="gatewayRunning"
    />

    <fieldset v-else :disabled="busy" class="min-w-0 space-y-4 border-0 p-0">
      <div class="space-y-1.5">
        <label :for="nameInputId" class="block text-caption font-medium text-fg-secondary">
          {{ t("settings.localGateway.clientDialog.nameLabel") }}
        </label>
        <UiInput
          ref="nameInput"
          :id="nameInputId"
          v-model="nameDraft"
          data-testid="gateway-client-name-input"
          :maxlength="MAX_CLIENT_NAME_LENGTH"
          :class="attempted && nameErrorKey ? 'border-stroke-danger focus:border-stroke-danger' : ''"
          :aria-invalid="Boolean(attempted && nameErrorKey)"
          :placeholder="t('settings.localGateway.clientDialog.namePlaceholder')"
          @commit="submit"
        />
        <p v-if="attempted && nameErrorKey" role="alert" class="text-caption-sm text-fg-danger">
          {{ t(nameErrorKey) }}
        </p>
      </div>

      <div class="space-y-1.5">
        <span class="block text-caption font-medium text-fg-secondary">
          {{ t("settings.localGateway.clientDialog.surfaceLabel") }}
        </span>
        <div
          v-if="editingClient"
          class="flex h-(--knovum-control-height-md) items-center gap-2 rounded-md border border-stroke-default bg-surface-muted/60 px-2.5"
        >
          <UiBadge
            :variant="editingClient.surface === 'external_mcp' ? 'accent' : 'neutral'"
            :class="editingClient.surface === 'external_mcp' ? '' : 'bg-surface-control'"
            size="sm"
          >
            {{ t(GATEWAY_SURFACE_LABEL_KEYS[editingClient.surface]) }}
          </UiBadge>
          <span class="truncate text-caption-sm text-fg-tertiary">
            {{ t("settings.localGateway.clientDialog.surfaceImmutableHint") }}
          </span>
        </div>
        <template v-else>
          <TabsRoot v-model="surfaceDraft">
            <UiSegmentedTabs
              :label="t('settings.localGateway.clientDialog.surfaceLabel')"
              :items="surfaceTabs"
            />
          </TabsRoot>
          <p class="text-caption-sm text-fg-tertiary">
            {{ t(GATEWAY_SURFACE_DESCRIPTION_KEYS[surfaceDraft]) }}
          </p>
        </template>
      </div>

      <div class="space-y-1.5">
        <label :for="accessSelectId" class="block text-caption font-medium text-fg-secondary">
          {{ t("settings.localGateway.clientDialog.accessLevelLabel") }}
        </label>
        <UiSelect
          :id="accessSelectId"
          v-model="accessLevelDraft"
          :label="t('settings.localGateway.clientDialog.accessLevelLabel')"
          :options="accessLevelOptions"
          :disabled="busy"
        />
        <p class="text-caption-sm text-fg-tertiary">
          {{ t(GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS[accessLevelDraft]) }}
        </p>
      </div>

      <div class="space-y-1.5">
        <span class="block text-caption font-medium text-fg-secondary">
          {{ t("settings.localGateway.scope.label") }}
        </span>
        <SpaceScopePicker
          v-model="allowedSpaceIdsDraft"
          :spaces="spaces"
          :disabled="busy"
          :error-message="attempted && scopeErrorKey ? t(scopeErrorKey) : undefined"
        />
      </div>
    </fieldset>

    <template #footer>
      <template v-if="isCodeView">
        <UiButton variant="primary" data-testid="gateway-token-done" @click="open = false">
          {{ t("common.done") }}
        </UiButton>
      </template>
      <template v-else>
        <UiButton variant="ghost" :disabled="busy" @click="open = false">
          {{ t("common.cancel") }}
        </UiButton>
        <UiButton
          variant="primary"
          data-testid="gateway-client-submit"
          :disabled="busy || (Boolean(editingClient) && !isDirty)"
          @click="submit"
        >
          {{ editingClient ? t("common.save") : t("settings.localGateway.clientDialog.createSubmit") }}
        </UiButton>
      </template>
    </template>
  </UiDialog>
</template>
