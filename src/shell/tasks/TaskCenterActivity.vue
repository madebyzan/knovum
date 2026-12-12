<script setup lang="ts">
import { observeElementRect, useVirtualizer, type Rect, type Virtualizer } from "@tanstack/vue-virtual";
import { computed, shallowRef, useTemplateRef, watch, type ComponentPublicInstance } from "vue";

import type { AppTask } from "../../foundation/tasks/task-model";
import { buildTaskActivities } from "./task-activity-grouping";
import TaskActivityGroup from "./TaskActivityGroup.vue";
import TaskActivitySingle from "./TaskActivitySingle.vue";

const ESTIMATED_ACTIVITY_HEIGHT_PX = 56;
const VIRTUAL_OVERSCAN_COUNT = 6;
const INITIAL_VIEWPORT_RECT = { width: 320, height: 448 };

function observeNonEmptyElementRect(
  instance: Virtualizer<HTMLDivElement, Element>,
  cb: (rect: Rect) => void,
) {
  return observeElementRect(instance, (rect) => {
    if (rect.height > 0) cb(rect);
  });
}

const props = defineProps<{ tasks: readonly AppTask[] }>();
const emit = defineEmits<{
  cancel: [taskId: string];
  cancelBatch: [taskIds: readonly string[]];
  dismiss: [taskId: string];
  dismissBatch: [taskIds: readonly string[]];
  retry: [taskId: string];
  retryBatch: [taskIds: readonly string[]];
  open: [taskId: string];
  resolve: [taskId: string];
}>();

const scroller = useTemplateRef<HTMLDivElement>("scroller");
const expandedGroupKeys = shallowRef<ReadonlySet<string>>(new Set());
const activities = computed(() => buildTaskActivities(props.tasks, expandedGroupKeys.value));

const virtualizer = useVirtualizer<HTMLDivElement, Element>(
  computed(() => ({
    count: activities.value.length,
    getScrollElement: () => scroller.value,
    getItemKey: (index: number) => activities.value[index]?.key ?? index,
    estimateSize: () => ESTIMATED_ACTIVITY_HEIGHT_PX,
    overscan: VIRTUAL_OVERSCAN_COUNT,
    initialRect: INITIAL_VIEWPORT_RECT,
    observeElementRect: observeNonEmptyElementRect,
  })),
);

const virtualActivities = computed(() =>
  virtualizer.value.getVirtualItems().flatMap((virtualItem) => {
    const activity = activities.value[virtualItem.index];
    return activity ? [{ virtualItem, activity }] : [];
  }),
);
const paddingTop = computed(() => virtualActivities.value[0]?.virtualItem.start ?? 0);
const paddingBottom = computed(() => {
  const last = virtualActivities.value.at(-1)?.virtualItem;
  return last ? Math.max(0, virtualizer.value.getTotalSize() - last.end) : 0;
});

watch(
  [activities, scroller],
  () => {
    const element = scroller.value;
    if (element && element.scrollTop === 0 && virtualizer.value.scrollOffset) {
      virtualizer.value.scrollOffset = 0;
    }
    virtualizer.value.measure();
  },
  { flush: "post" },
);

function measureItem(target: Element | ComponentPublicInstance | null) {
  if (!(target instanceof HTMLElement) || target.offsetHeight === 0) return;
  virtualizer.value.measureElement(target);
}

function toggleGroup(groupKey: string) {
  const next = new Set(expandedGroupKeys.value);
  if (next.has(groupKey)) next.delete(groupKey);
  else next.add(groupKey);
  expandedGroupKeys.value = next;
}
</script>

<template>
  <div ref="scroller" class="max-h-[min(28rem,70vh)] overflow-x-hidden overflow-y-auto overscroll-contain">
    <div
      v-if="activities.length"
      class="w-full"
      :style="{ paddingTop: `${paddingTop}px`, paddingBottom: `${paddingBottom}px` }"
    >
      <div
        v-for="{ virtualItem, activity } in virtualActivities"
        :key="String(virtualItem.key)"
        :ref="measureItem"
        :data-index="virtualItem.index"
        class="w-full"
        :class="virtualItem.index === 0 ? '[&>*]:border-t-0' : undefined"
      >
        <TaskActivityGroup
          v-if="activity.kind === 'group'"
          :group="activity"
          @toggle="toggleGroup"
          @cancel-batch="emit('cancelBatch', $event)"
          @dismiss-batch="emit('dismissBatch', $event)"
          @retry-batch="emit('retryBatch', $event)"
          @resolve="emit('resolve', $event)"
        />
        <TaskActivitySingle
          v-else
          :task="activity.task"
          :nested="activity.nested"
          @cancel="emit('cancel', $event)"
          @dismiss="emit('dismiss', $event)"
          @retry="emit('retry', $event)"
          @open="emit('open', $event)"
          @resolve="emit('resolve', $event)"
        />
      </div>
    </div>
  </div>
</template>
