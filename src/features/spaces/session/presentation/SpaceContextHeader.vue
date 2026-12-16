<script setup lang="ts">
import { ArrowLeft, X } from "@lucide/vue";
import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";

import { workspaceRightTopbarSlotKey } from "../../../../shared/contracts/workspace-right-topbar-slot";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";

defineProps<{
  title?: string | undefined;
  subtitle?: string | undefined;
  back?: boolean;
  closable?: boolean;
}>();
const emit = defineEmits<{ back: []; close: [] }>();
const { t } = useI18n();
const rightTopbarSlot = inject(workspaceRightTopbarSlotKey, undefined);
const teleportTarget = computed(() => rightTopbarSlot?.value ?? null);
</script>

<template>
  <Teleport v-if="teleportTarget" :to="teleportTarget">
    <div class="flex min-w-0 flex-1 items-center gap-1.5">
      <UiIconButton v-if="back" :label="t('common.back')" size="sm" @click="emit('back')">
        <ArrowLeft class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>
      <slot name="leading" />
      <div v-if="title || subtitle" class="min-w-0 flex-1">
        <h2 v-if="title" class="truncate text-title-sm font-semibold tracking-title">{{ title }}</h2>
        <p v-if="subtitle" class="mt-0.5 truncate text-caption-sm text-fg-tertiary">{{ subtitle }}</p>
      </div>
      <div class="ml-auto flex shrink-0 items-center gap-0.5">
        <slot name="actions" />
        <UiIconButton v-if="closable" :label="t('common.close')" size="sm" @click="emit('close')">
          <X class="size-3.5" :stroke-width="1.55" />
        </UiIconButton>
      </div>
    </div>
  </Teleport>
  <header
    v-else
    class="flex h-(--knovum-titlebar-height) shrink-0 items-center gap-2 border-b border-(--knovum-window-border-color) bg-surface-panel px-3"
  >
    <UiIconButton v-if="back" :label="t('common.back')" size="sm" @click="emit('back')">
      <ArrowLeft class="size-3.5" :stroke-width="1.55" />
    </UiIconButton>
    <slot name="leading" />
    <div v-if="title || subtitle" class="min-w-0 flex-1">
      <h2 v-if="title" class="truncate text-title-sm font-semibold tracking-title">{{ title }}</h2>
      <p v-if="subtitle" class="mt-0.5 truncate text-caption-sm text-fg-tertiary">{{ subtitle }}</p>
    </div>
    <slot name="actions" />
    <UiIconButton v-if="closable" :label="t('common.close')" size="sm" @click="emit('close')">
      <X class="size-3.5" :stroke-width="1.55" />
    </UiIconButton>
  </header>
</template>
