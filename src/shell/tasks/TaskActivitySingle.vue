<script setup lang="ts">
import { ArrowUpRight, CircleStop, RotateCcw, Settings2, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { AppTask } from "../../foundation/tasks/task-model";
import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiProgress from "../../shared/ui/UiProgress.vue";
import UiShimmerText from "../../shared/ui/UiShimmerText.vue";
import UiSpinner from "../../shared/ui/UiSpinner.vue";
import {
  canCancelTask,
  canDismissTask,
  describeTaskActivity,
  isActiveTask,
  taskStatusClass,
  taskStatusIcon,
  taskStatusIconClass,
} from "./task-presentation";

const props = withDefaults(defineProps<{ task: AppTask; nested?: boolean }>(), { nested: false });
const emit = defineEmits<{
  cancel: [taskId: string];
  dismiss: [taskId: string];
  retry: [taskId: string];
  open: [taskId: string];
  resolve: [taskId: string];
}>();
const { t } = useI18n();
const presentation = computed(() => describeTaskActivity(props.task, t));
</script>

<template>
  <div
    class="relative grid grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-2 border-t border-stroke-divider py-2.5 pr-3 transition-colors duration-100 hover:bg-surface-control/40"
    :class="
      nested
        ? 'bg-surface-control/20 pl-7 before:pointer-events-none before:absolute before:inset-y-0 before:left-4 before:w-px before:bg-stroke-divider'
        : 'pl-3'
    "
  >
    <UiSpinner v-if="task.status === 'running'" class="mt-1" size="sm" tone="accent" />
    <component
      :is="taskStatusIcon(task.status)"
      v-else
      class="mt-1 size-3"
      :class="taskStatusIconClass(task.status)"
      aria-hidden="true"
    />
    <div class="min-w-0">
      <div class="flex min-w-0 items-center gap-2">
        <button
          v-if="task.openable"
          type="button"
          :title="task.title"
          class="min-w-0 flex-1 truncate rounded-md text-left text-label transition-colors duration-100 hover:text-fg-accent focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @click="emit('open', task.id)"
        >
          {{ task.title }}
        </button>
        <span v-else class="min-w-0 flex-1 truncate text-label" :title="task.title">
          {{ task.title }}
        </span>
        <span class="shrink-0 font-mono text-caption-sm tabular-nums" :class="taskStatusClass(task.status)">
          {{ presentation.badge }}
        </span>
      </div>
      <p
        v-if="presentation.subtitle"
        :title="presentation.subtitle"
        class="mt-0.5 truncate text-caption text-fg-tertiary"
      >
        <template v-if="presentation.scope">
          <span class="sr-only">{{ t("tasks.scope") }}: </span>{{ presentation.scope }}
        </template>
        <span v-if="presentation.scope && presentation.subject" aria-hidden="true"> · </span>
        <template v-if="presentation.subject">
          <span class="sr-only">{{ t("tasks.subject") }}: </span>{{ presentation.subject }}
        </template>
      </p>
    </div>
    <div class="flex items-center justify-end gap-0.5">
      <UiIconButton
        v-if="task.status === 'attention' && task.resolvable"
        :label="t('tasks.resolve')"
        tooltip
        size="sm"
        @click="emit('resolve', task.id)"
      >
        <Settings2 class="size-3" />
      </UiIconButton>
      <UiIconButton
        v-if="task.status === 'attention' && task.openable"
        :label="t('tasks.openSubject')"
        tooltip
        size="sm"
        @click="emit('open', task.id)"
      >
        <ArrowUpRight class="size-3" />
      </UiIconButton>
      <UiIconButton
        v-if="canCancelTask(task.status) && task.cancellable"
        :label="t('tasks.cancel')"
        tooltip
        size="sm"
        @click="emit('cancel', task.id)"
      >
        <CircleStop class="size-3" />
      </UiIconButton>
      <UiIconButton
        v-if="(task.status === 'failed' || task.status === 'attention') && task.retryable"
        :label="t('common.retry')"
        tooltip
        size="sm"
        @click="emit('retry', task.id)"
      >
        <RotateCcw class="size-3" />
      </UiIconButton>
      <UiIconButton
        v-if="canDismissTask(task)"
        :label="t('tasks.dismiss')"
        tooltip
        size="sm"
        @click="emit('dismiss', task.id)"
      >
        <X class="size-3" />
      </UiIconButton>
      <UiIconButton
        v-if="task.cancelling && !task.durable"
        :label="t('tasks.forceDismiss')"
        tooltip
        size="sm"
        @click="emit('dismiss', task.id)"
      >
        <X class="size-3" />
      </UiIconButton>
    </div>
    <p
      v-if="task.cancelling"
      :title="t('tasks.cancelling')"
      class="col-start-2 col-end-4 mt-1 truncate text-caption text-fg-tertiary"
    >
      {{ t("tasks.cancelling") }}
    </p>
    <p
      v-else-if="presentation.statusMessage && task.status !== 'failed'"
      :title="presentation.statusMessage"
      class="col-start-2 col-end-4 mt-1 text-caption text-fg-tertiary"
      :class="isActiveTask(task.status) ? 'truncate' : 'line-clamp-2 wrap-break-word'"
    >
      <UiShimmerText v-if="task.status === 'running'">{{ presentation.statusMessage }}</UiShimmerText>
      <template v-else>{{ presentation.statusMessage }}</template>
    </p>
    <div v-else-if="task.status === 'failed'" class="col-start-2 col-end-4 mt-1 min-w-0">
      <p
        :title="presentation.statusMessage ?? t('tasks.failed')"
        class="line-clamp-3 text-caption wrap-break-word text-fg-secondary select-text"
      >
        {{ presentation.statusMessage ?? t("tasks.failed") }}
      </p>
    </div>
    <div
      v-if="task.status === 'running' && task.progress !== undefined"
      class="col-start-2 col-end-4 mt-2 min-w-0"
    >
      <UiProgress :value="task.progress" :label="task.title" />
    </div>
  </div>
</template>
