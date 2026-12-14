<script setup lang="ts">
import { Check, ChevronRight } from "@lucide/vue";
import { DropdownMenuPortal, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "reka-ui";
import { useI18n } from "vue-i18n";

import { SUBMENU_CONTENT_CLASSES } from "../../../../shared/ui/ui-classes";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import { LABEL_KEY_BY_TRANSLATION_TARGET } from "../../ai/translation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useNodeTranslationPicker } from "./use-node-translation-picker";

const props = defineProps<{
  node: SpaceCanvasNode;
}>();

const { t } = useI18n();
const picker = useNodeTranslationPicker(() => props.node);
</script>

<template>
  <template
    v-if="picker.executionTargetOptions.value.length > 1 && picker.activeExecutionTargetOption.value"
  >
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        class="flex h-interaction w-full cursor-default items-center gap-1.5 rounded-md px-2 text-caption text-fg-secondary outline-none data-[highlighted]:bg-surface-control-hover data-[highlighted]:text-fg-primary"
      >
        <UiKnovumAiIcon class="size-3.5 shrink-0 text-fg-tertiary" />
        <span class="min-w-0 flex-1 truncate font-medium text-fg-primary">
          {{ picker.activeExecutionTargetOption.value.name }}
        </span>
        <UiBadge v-if="picker.activeExecutionTargetOption.value.preferred" size="sm" class="shrink-0">
          {{ t("ai.modelChoice.default") }}
        </UiBadge>
        <ChevronRight class="size-3 shrink-0 text-fg-tertiary" />
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent
          :side-offset="4"
          :align-offset="-4"
          :class="[SUBMENU_CONTENT_CLASSES, 'max-h-64 w-max max-w-80 min-w-52 overflow-y-auto']"
        >
          <UiDropdownMenuItem
            v-for="option in picker.executionTargetOptions.value"
            :key="option.id"
            class="h-auto min-h-interaction justify-between gap-2.5 py-1.5"
            @select.prevent="picker.selectExecutionTarget(option.id)"
          >
            <span class="flex min-w-0 items-center gap-2">
              <Check
                class="size-3 shrink-0 text-fg-accent"
                :class="
                  option.id === picker.activeExecutionTargetOption.value.id ? 'opacity-100' : 'opacity-0'
                "
                :stroke-width="2"
              />
              <span class="min-w-0">
                <span class="block truncate font-medium text-fg-primary">{{ option.name }}</span>
                <span v-if="option.description" class="block truncate text-caption-sm text-fg-tertiary">
                  {{ option.description }}
                </span>
              </span>
            </span>
            <UiBadge v-if="option.preferred" size="sm" class="shrink-0">
              {{ t("ai.modelChoice.default") }}
            </UiBadge>
          </UiDropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
    <UiSeparator class="my-1.5" />
  </template>

  <div class="grid grid-cols-2 gap-0.5">
    <UiDropdownMenuItem
      v-for="language in picker.languages"
      :key="language"
      :class="language === picker.recommendedLanguage.value && 'bg-surface-control/70 font-medium'"
      @select="picker.translate(language)"
    >
      <span class="truncate">{{ t(LABEL_KEY_BY_TRANSLATION_TARGET[language]) }}</span>
    </UiDropdownMenuItem>
  </div>
</template>
