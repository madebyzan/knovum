<script setup lang="ts">
import { ChevronDown, ChevronRight, CircleStop, RotateCcw, Settings2, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiProgress from "../../shared/ui/UiProgress.vue";
import UiShimmerText from "../../shared/ui/UiShimmerText.vue";
import UiSpinner from "../../shared/ui/UiSpinner.vue";
import type { GroupedTaskActivity } from "./task-activity-grouping";
import {
  isActiveTask,
  taskStatusBadge,
  taskStatusClass,
  taskStatusIcon,
  taskStatusIconClass,
} from "./task-presentation";

const props = defineProps<{ group: GroupedTaskActivity }>();
const emit = defineEmits<{
  toggle: [groupKey: string];
  cancelBatch: [taskIds: readonly string[]];
  dismissBatch: [taskIds: readonly string[]];
  retryBatch: [taskIds: readonly string[]];
  resolve: [taskId: string];
}>();
const { t } = useI18n();
const badge = computed(() => taskStatusBadge(props.group.status, t, props.group.progress));
const rawGroupKey = computed(() => props.group.key.replace(/^group:/, ""));
const statusMessage = computed(() => {
  const message = props.group.statusMessage;
  if (!message) return undefined;
  if (message === badge.value.trim() || message === props.group.title.trim()) return undefined;
  return message;
});
</script>

<template>
  <div
    class="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-2 border-t border-stroke-divider px-3 py-2.5"
  >
    <UiSpinner v-if="group.status === 'running'" class="mt-1" size="sm" tone="accent" />
    <component
      :is="taskStatusIcon(group.status)"
      v-else
      class="mt-1 size-3"
      :class="taskStatusIconClass(group.status)"
      aria-hidden="true"
    />
    <div class="min-w-0">
      <div class="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          :aria-expanded="group.expanded"
          :aria-label="group.expanded ? t('tasks.collapseGroup') : t('tasks.expandGroup')"
          :title="group.title"
          class="flex min-w-0 flex-1 items-center gap-1 rounded-md text-left text-label hover:text-fg-accent focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @click="emit('toggle', rawGroupKey)"
        >
          <ChevronDown v-if="group.expanded" class="size-3 shrink-0 text-fg-tertiary" aria-hidden="true" />
          <ChevronRight v-else class="size-3 shrink-0 text-fg-tertiary" aria-hidden="true" />
          <span class="min-w-0 truncate">{{ group.title }}</span>
          <span
            class="shrink-0 rounded-full bg-surface-control px-1.5 py-0.5 font-mono text-caption-sm tabular-nums text-fg-secondary"
          >
            {{ group.tasks.length }}
          </span>
        </button>
        <span class="shrink-0 font-mono text-caption-sm tabular-nums" :class="taskStatusClass(group.status)">
          {{ badge }}
        </span>
      </div>
      <p
        v-if="group.scope?.label"
        :title="group.scope.label"
        class="mt-0.5 truncate text-caption text-fg-tertiary"
      >
        <span class="sr-only">{{ t("tasks.scope") }}: </span>{{ group.scope.label }}
      </p>
    </div>
    <div class="flex items-center justify-end gap-0.5">
      <UiIconButton
        v-if="group.resolvableTaskId"
        :label="t('tasks.resolve')"
        tooltip
        size="sm"
        @click="emit('resolve', group.resolvableTaskId)"
      >
        <Settings2 class="size-3" />
      </UiIconButton>
      <UiIconButton
        v-if="group.cancellableTaskIds.length"
        :label="t('tasks.cancelGroup')"
        size="sm"
        @click="emit('cancelBatch', group.cancellableTaskIds)"
      >
        <CircleStop class="size-3" />
      </UiIconButton>
      <UiIconButton
        v-if="group.retryableTaskIds.length"
        :label="t('tasks.retryGroup')"
        size="sm"
        @click="emit('retryBatch', group.retryableTaskIds)"
      >
        <RotateCcw class="size-3" />
      </UiIconButton>
      <UiIconButton
        v-if="group.dismissibleTaskIds.length"
        :label="t('tasks.dismissGroup')"
        size="sm"
        @click="emit('dismissBatch', group.dismissibleTaskIds)"
      >
        <X class="size-3" />
      </UiIconButton>
    </div>
    <p
      v-if="group.cancelling"
      :title="t('tasks.cancelling')"
      class="col-start-2 col-end-4 mt-1 truncate text-caption text-fg-tertiary"
    >
      {{ t("tasks.cancelling") }}
    </p>
    <p
      v-else-if="statusMessage && group.status !== 'failed'"
      :title="statusMessage"
      class="col-start-2 col-end-4 mt-1 text-caption text-fg-tertiary"
      :class="isActiveTask(group.status) ? 'truncate' : 'line-clamp-2 wrap-break-word'"
    >
      <UiShimmerText v-if="group.status === 'running'">{{ statusMessage }}</UiShimmerText>
      <template v-else>{{ statusMessage }}</template>
    </p>
    <div v-else-if="group.status === 'failed'" class="col-start-2 col-end-4 mt-1 min-w-0">
      <p
        :title="statusMessage ?? t('tasks.failed')"
        class="line-clamp-3 text-caption wrap-break-word text-fg-secondary select-text"
      >
        {{ statusMessage ?? t("tasks.failed") }}
      </p>
    </div>
    <div
      v-if="group.status === 'running' && group.progress !== undefined"
      class="col-start-2 col-end-4 mt-2 min-w-0"
    >
      <UiProgress :value="group.progress" :label="group.title" />
    </div>
  </div>
</template>
