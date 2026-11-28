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
  isActiveTask,
  isTerminalTask,
  taskActivityRow,
  taskStatusClass,
  taskStatusIcon,
  taskStatusIconClass,
} from "./task-presentation";

const props = defineProps<{ tasks: readonly AppTask[] }>();
const emit = defineEmits<{
  cancel: [taskId: string];
  dismiss: [taskId: string];
  retry: [taskId: string];
  open: [taskId: string];
  resolve: [taskId: string];
}>();
const { t } = useI18n();
const rows = computed(() => props.tasks.map((task) => taskActivityRow(task, t)));
</script>

<template>
  <div
    class="max-h-[min(28rem,70vh)] overflow-x-hidden overflow-y-auto overscroll-contain"
    aria-live="polite"
  >
    <div
      v-for="{ task, badge, subtitle, scope, subject, statusMessage } in rows"
      :key="task.id"
      class="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-2 border-t border-stroke-divider px-3 py-2.5 first:border-t-0"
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
            class="min-w-0 flex-1 truncate rounded-md text-left text-label hover:text-fg-accent focus-visible:outline-2 focus-visible:outline-stroke-focus"
            @click="emit('open', task.id)"
          >
            {{ task.title }}
          </button>
          <span v-else class="min-w-0 flex-1 truncate text-label" :title="task.title">
            {{ task.title }}
          </span>
          <span class="shrink-0 font-mono text-caption-sm tabular-nums" :class="taskStatusClass(task.status)">
            {{ badge }}
          </span>
        </div>
        <p v-if="subtitle" :title="subtitle" class="mt-0.5 truncate text-caption text-fg-tertiary">
          <template v-if="scope">
            <span class="sr-only">{{ t("tasks.scope") }}: </span>{{ scope }}
          </template>
          <span v-if="scope && subject" aria-hidden="true"> · </span>
          <template v-if="subject">
            <span class="sr-only">{{ t("tasks.subject") }}: </span>{{ subject }}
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
          size="sm"
          @click="emit('open', task.id)"
        >
          <ArrowUpRight class="size-3" />
        </UiIconButton>
        <UiIconButton
          v-if="canCancelTask(task.status) && task.cancellable"
          :label="t('tasks.cancel')"
          size="sm"
          @click="emit('cancel', task.id)"
        >
          <CircleStop class="size-3" />
        </UiIconButton>
        <UiIconButton
          v-if="(task.status === 'failed' || task.status === 'attention') && task.retryable"
          :label="t('common.retry')"
          size="sm"
          @click="emit('retry', task.id)"
        >
          <RotateCcw class="size-3" />
        </UiIconButton>
        <UiIconButton
          v-if="
            !isActiveTask(task.status) &&
            (!task.durable || isTerminalTask(task.status) || Boolean(task.dismissible))
          "
          :label="t('tasks.dismiss')"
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
        v-else-if="statusMessage && task.status !== 'failed'"
        :title="statusMessage"
        class="col-start-2 col-end-4 mt-1 text-caption text-fg-tertiary"
        :class="isActiveTask(task.status) ? 'truncate' : 'line-clamp-2 wrap-break-word'"
      >
        <UiShimmerText v-if="task.status === 'running'">{{ statusMessage }}</UiShimmerText>
        <template v-else>{{ statusMessage }}</template>
      </p>
      <div v-else-if="task.status === 'failed'" class="col-start-2 col-end-4 mt-1 min-w-0">
        <p
          :title="statusMessage ?? t('tasks.failed')"
          class="line-clamp-3 text-caption wrap-break-word text-fg-secondary select-text"
        >
          {{ statusMessage ?? t("tasks.failed") }}
        </p>
      </div>
      <div
        v-if="task.status === 'running' && task.progress !== undefined"
        class="col-start-2 col-end-4 mt-2 min-w-0"
      >
        <UiProgress :value="task.progress" :label="task.title" />
      </div>
    </div>
  </div>
</template>
