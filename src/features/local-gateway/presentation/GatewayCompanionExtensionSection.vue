<script setup lang="ts">
import { Ellipsis, FolderOpen, KeyRound } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../foundation/desktop/CopyButton.vue";
import type { CompanionExtensionStatus } from "../../../shared/contracts/generated/settings/CompanionExtensionStatus";
import UiBadge from "../../../shared/ui/UiBadge.vue";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../shared/ui/UiIconButton.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import GatewaySettingField from "./GatewaySettingField.vue";

const props = defineProps<{
  extension: CompanionExtensionStatus | undefined;
  connected?: boolean;
  gatewayRunning: boolean;
  opening: boolean;
}>();

const emit = defineEmits<{
  openFolder: [];
  openPairing: [];
}>();

const { t } = useI18n();
const CHROME_EXTENSIONS_URL = "chrome://extensions";

const overflowItems = computed(() => [
  {
    id: "manual-pairing",
    label: t("settings.localGateway.companionExtension.manualPairAction"),
    icon: KeyRound,
    disabled: !props.gatewayRunning,
    onSelect: () => emit("openPairing"),
  },
]);
</script>

<template>
  <UiSettingsSection id="settings-local-gateway-extension" tabindex="-1">
    <GatewaySettingField
      :label="t('settings.localGateway.companionExtension.title')"
      :description="t('settings.localGateway.companionExtension.description')"
    >
      <div class="flex shrink-0 items-center gap-2">
        <UiBadge v-if="connected" variant="success" size="sm" data-testid="gateway-extension-connected-badge">
          {{ t("settings.localGateway.companionExtension.connectedBadge") }}
        </UiBadge>
        <span
          v-if="extension?.version"
          data-testid="gateway-extension-version"
          class="font-mono text-caption text-fg-tertiary tabular-nums"
        >
          v{{ extension.version }}
        </span>
        <UiButton
          size="sm"
          variant="secondary"
          data-testid="gateway-open-extension-dir"
          :disabled="!extension?.ready || opening"
          @click="emit('openFolder')"
        >
          <FolderOpen class="size-3.5" :stroke-width="1.6" />
          {{ t("settings.localGateway.companionExtension.openFolderAction") }}
        </UiButton>
        <UiDropdownMenu :items="overflowItems">
          <template #trigger>
            <UiIconButton
              size="sm"
              tooltip
              data-testid="gateway-extension-more"
              :label="t('settings.localGateway.companionExtension.moreActions')"
            >
              <Ellipsis class="size-3.5" />
            </UiIconButton>
          </template>
        </UiDropdownMenu>
      </div>
    </GatewaySettingField>

    <div
      v-if="extension && (!extension.ready || !connected)"
      class="border-t border-stroke-divider bg-surface-muted/40 px-4 py-2.5"
    >
      <ol v-if="extension.ready" class="space-y-1 text-caption-sm leading-relaxed text-fg-secondary">
        <li class="flex items-center justify-between gap-3">
          <span class="min-w-0">
            <span class="mr-1.5 font-mono text-fg-tertiary">1.</span>
            {{ t("settings.localGateway.companionExtension.stepOpenExtensions") }}
          </span>
          <div class="flex shrink-0 items-center gap-1">
            <code class="font-mono text-fg-primary select-all">
              {{ CHROME_EXTENSIONS_URL }}
            </code>
            <CopyButton :text="CHROME_EXTENSIONS_URL" />
          </div>
        </li>
        <li>
          <span class="mr-1.5 font-mono text-fg-tertiary">2.</span>
          {{ t("settings.localGateway.companionExtension.stepLoadExtension") }}
        </li>
      </ol>

      <p v-else class="text-caption-sm text-fg-tertiary">
        {{ t("settings.localGateway.companionExtension.unavailableHint") }}
      </p>
    </div>
  </UiSettingsSection>
</template>
