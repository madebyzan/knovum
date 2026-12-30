<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";

import { runAppCommandById } from "../../../../foundation/commands/run-app-command";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { useSpaceStore } from "../../session/space-store";

const store = useSpaceStore();
const { canNavigateBack, canNavigateForward, surface } = storeToRefs(store);
const { t } = useI18n();
</script>

<template>
  <div v-if="surface.kind !== 'library' && surface.kind !== 'publishing'" class="flex items-center gap-0.5">
    <UiIconButton
      :label="t('spaces.space.back')"
      shortcut="Alt+ArrowLeft"
      tooltip-side="bottom"
      size="sm"
      :disabled="!canNavigateBack"
      @click="runAppCommandById('spaces.navigate-back')"
    >
      <ChevronLeft class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
    <UiIconButton
      :label="t('spaces.space.forward')"
      shortcut="Alt+ArrowRight"
      tooltip-side="bottom"
      size="sm"
      :disabled="!canNavigateForward"
      @click="runAppCommandById('spaces.navigate-forward')"
    >
      <ChevronRight class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
  </div>
</template>
