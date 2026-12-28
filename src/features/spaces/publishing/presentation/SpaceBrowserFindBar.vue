<script setup lang="ts">
import { ChevronDown, ChevronUp, Search, X } from "@lucide/vue";
import { nextTick, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";

const emit = defineEmits<{
  find: [query: string, forward: boolean];
  close: [];
}>();

const { t } = useI18n();
const query = ref("");
const inputRef = useTemplateRef<InstanceType<typeof UiInput>>("inputRef");

function triggerFind(forward: boolean) {
  const trimmed = query.value.trim();
  if (!trimmed) return;
  emit("find", trimmed, forward);
}

function handleCommit(event: KeyboardEvent) {
  event.preventDefault();
  triggerFind(!event.shiftKey);
}

function handleCancel(event: KeyboardEvent) {
  event.preventDefault();
  emit("close");
}

function focusInput() {
  inputRef.value?.focus();
  inputRef.value?.select();
}

onMounted(() => {
  void nextTick(focusInput);
});

defineExpose({ focusInput });
</script>

<template>
  <div
    class="flex h-9 shrink-0 items-center gap-1.5 border-b border-stroke-divider bg-surface-panel px-2.5 select-none"
  >
    <Search class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
    <UiInput
      ref="inputRef"
      v-model="query"
      size="sm"
      class="h-7 min-w-0 flex-1"
      :placeholder="t('spaces.publishing.browser.findPlaceholder')"
      @commit="handleCommit"
      @cancel="handleCancel"
    />
    <UiIconButton
      size="sm"
      :label="t('spaces.publishing.browser.findPrevious')"
      :disabled="!query.trim()"
      tooltip
      @click="triggerFind(false)"
    >
      <ChevronUp class="size-3.5" :stroke-width="1.65" />
    </UiIconButton>
    <UiIconButton
      size="sm"
      :label="t('spaces.publishing.browser.findNext')"
      :disabled="!query.trim()"
      tooltip
      @click="triggerFind(true)"
    >
      <ChevronDown class="size-3.5" :stroke-width="1.65" />
    </UiIconButton>
    <UiIconButton size="sm" :label="t('common.close')" tooltip @click="emit('close')">
      <X class="size-3.5" :stroke-width="1.7" />
    </UiIconButton>
  </div>
</template>
