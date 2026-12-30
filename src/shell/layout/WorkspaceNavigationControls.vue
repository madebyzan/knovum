<script setup lang="ts">
import { useI18n } from "vue-i18n";

import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiSidebarToggleIcon from "../../shared/ui/UiSidebarToggleIcon.vue";

const props = withDefaults(
  defineProps<{
    sidebarPinned: boolean;
    previewTrigger?: boolean;
  }>(),
  { previewTrigger: false },
);
const emit = defineEmits<{
  "toggle-sidebar": [];
  "preview-sidebar": [];
  "cancel-sidebar-preview": [];
}>();
const { t } = useI18n();

function handlePointerEnter() {
  if (props.previewTrigger) emit("preview-sidebar");
}
function handlePointerLeave() {
  if (props.previewTrigger) emit("cancel-sidebar-preview");
}
</script>

<template>
  <div
    class="pointer-events-auto flex items-center"
    @pointerenter="handlePointerEnter"
    @pointerleave="handlePointerLeave"
  >
    <UiIconButton
      :label="t('shell.layout.toggleSidebar')"
      aria-controls="spaces-sidebar"
      :aria-expanded="sidebarPinned"
      shortcut="$mod+B"
      tooltip-side="bottom"
      size="sm"
      @click="emit('toggle-sidebar')"
    >
      <UiSidebarToggleIcon class="size-4" side="left" :open="sidebarPinned" />
    </UiIconButton>
  </div>
</template>
