<script setup lang="ts">
import { FolderOpen } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../foundation/desktop/CopyButton.vue";
import type { CompanionExtensionStatus } from "../../../shared/contracts/generated/settings/CompanionExtensionStatus";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import GatewaySettingField from "./GatewaySettingField.vue";

defineProps<{
  extension: CompanionExtensionStatus | undefined;
  opening: boolean;
}>();

const emit = defineEmits<{
  openFolder: [];
}>();

const { t } = useI18n();
const CHROME_EXTENSIONS_URL = "chrome://extensions";
</script>

<template>
  <UiSettingsSection id="settings-local-gateway-extension" tabindex="-1">
    <GatewaySettingField
      :label="t('settings.localGateway.companionExtension.title')"
      :description="t('settings.localGateway.companionExtension.description')"
    >
      <div class="flex shrink-0 items-center gap-2">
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
      </div>
    </GatewaySettingField>

    <div
      v-if="extension"
      class="divide-y divide-stroke-divider border-t border-stroke-divider bg-surface-muted/60"
    >
      <div v-if="extension.installDir" class="flex min-h-10 items-center justify-between gap-4 px-4 py-2">
        <span class="shrink-0 text-caption text-fg-secondary">
          {{ t("settings.localGateway.companionExtension.folderLabel") }}
        </span>
        <div class="flex min-w-0 items-center gap-1.5">
          <code
            data-testid="gateway-extension-install-dir"
            class="truncate font-mono text-caption text-fg-primary select-all"
            :title="extension.installDir"
          >
            {{ extension.installDir }}
          </code>
          <CopyButton :text="extension.installDir" />
        </div>
      </div>

      <div class="flex items-center justify-between gap-4 px-4 py-2">
        <span class="min-w-0 text-caption-sm leading-relaxed text-fg-tertiary">
          {{
            extension.ready
              ? t("settings.localGateway.companionExtension.installHint")
              : t("settings.localGateway.companionExtension.unavailableHint")
          }}
        </span>
        <div v-if="extension.ready" class="flex shrink-0 items-center gap-1">
          <code class="font-mono text-caption-sm text-fg-secondary select-all">
            {{ CHROME_EXTENSIONS_URL }}
          </code>
          <CopyButton :text="CHROME_EXTENSIONS_URL" />
        </div>
      </div>
    </div>
  </UiSettingsSection>
</template>
