<script setup lang="ts">
import { ToolbarButton } from "reka-ui";
import { useI18n } from "vue-i18n";

import UiExportIcon from "../../../../../shared/ui/UiExportIcon.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import type { ExportTarget } from "../../../assets/export/target";
import SpaceExportMenu from "../../../export/presentation/SpaceExportMenu.vue";

defineProps<{ target: ExportTarget | undefined }>();
const emit = defineEmits<{ save: [format: string] }>();
const { t } = useI18n();
</script>

<template>
  <SpaceExportMenu :target="target" side="top" align="center" @save="emit('save', $event)">
    <template #trigger>
      <ToolbarButton as-child>
        <UiIconButton :label="t('common.export')" :title="t('common.export')" :disabled="!target">
          <UiExportIcon class="size-4" />
        </UiIconButton>
      </ToolbarButton>
    </template>
  </SpaceExportMenu>
</template>
