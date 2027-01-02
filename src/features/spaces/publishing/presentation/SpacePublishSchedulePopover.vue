<script setup lang="ts">
import { fromAbsolute, getLocalTimeZone, toCalendarDateTime } from "@internationalized/date";
import { CalendarClock, X } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import { getPlatformSpec } from "../destinations/catalog";
import { formatShortDateTime } from "../publish-metrics-format";

const props = defineProps<{
  platformId: SocialPlatformId;
  scheduledAt: number | null;
  selectedCount: number;
}>();

const emit = defineEmits<{
  "update:scheduledAt": [value: number | null];
  applyToAll: [value: number | null];
}>();

const { t } = useI18n();
const open = ref(false);

const constraint = computed(() => getPlatformSpec(props.platformId).scheduleConstraint);

function formatLocalDateTimeInput(zdt: ReturnType<typeof fromAbsolute>): string {
  return toCalendarDateTime(zdt).toString().slice(0, 16);
}

function toLocalInputValue(epochMs: number | null): string {
  if (!epochMs) return "";
  return formatLocalDateTimeInput(fromAbsolute(epochMs, getLocalTimeZone()));
}

const inputValue = computed({
  get: () => toLocalInputValue(props.scheduledAt),
  set: (raw: string) => {
    if (!raw) {
      emit("update:scheduledAt", null);
      return;
    }
    const parsed = new Date(raw).getTime();
    if (Number.isFinite(parsed)) emit("update:scheduledAt", parsed);
  },
});

const minInputValue = computed(() => {
  const mins = constraint.value?.minAheadMinutes ?? 15;
  return formatLocalDateTimeInput(fromAbsolute(Date.now(), getLocalTimeZone()).add({ minutes: mins }));
});

const maxInputValue = computed(() => {
  const days = constraint.value?.maxAheadDays ?? 14;
  return formatLocalDateTimeInput(fromAbsolute(Date.now(), getLocalTimeZone()).add({ days }));
});

function pickRelativeHours(hours: number) {
  const target = fromAbsolute(Date.now(), getLocalTimeZone())
    .add({ hours })
    .set({ second: 0, millisecond: 0 });
  emit("update:scheduledAt", target.toDate().getTime());
}

function pickPresetHour(daysOffset: number, hour: number) {
  const now = fromAbsolute(Date.now(), getLocalTimeZone());
  const minTarget = now.add({ minutes: constraint.value?.minAheadMinutes ?? 60 });
  let target = now.add({ days: daysOffset }).set({ hour, minute: 0, second: 0, millisecond: 0 });
  if (target.compare(minTarget) < 0) {
    target = target.add({ days: 1 });
  }
  emit("update:scheduledAt", target.toDate().getTime());
}

function clearSchedule() {
  emit("update:scheduledAt", null);
  open.value = false;
}
</script>

<template>
  <UiPopover v-model:open="open" align="end" class="w-72 p-3">
    <template #trigger>
      <button
        type="button"
        data-testid="publish-schedule-trigger"
        class="inline-flex h-7.5 items-center gap-1.5 rounded-lg border px-2.5 text-caption transition-colors duration-100"
        :class="
          scheduledAt
            ? 'border-stroke-accent/40 bg-surface-accent-subtle font-medium text-fg-accent'
            : 'border-stroke-divider bg-surface-raised text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
        "
        :title="t('spaces.publishing.schedule.title')"
      >
        <CalendarClock class="size-3.5 shrink-0" :stroke-width="1.6" />
        <span class="tabular-nums">
          {{ scheduledAt ? formatShortDateTime(scheduledAt) : t("spaces.publishing.schedule.button") }}
        </span>
      </button>
    </template>

    <div class="space-y-3">
      <div class="flex items-center justify-between">
        <span class="text-caption font-medium text-fg-primary">
          {{ t("spaces.publishing.schedule.title") }}
        </span>
        <button
          v-if="scheduledAt"
          type="button"
          class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-caption-sm text-fg-tertiary hover:bg-surface-control-hover hover:text-fg-primary"
          @click="clearSchedule"
        >
          <X class="size-3" />
          <span>{{ t("spaces.publishing.schedule.clear") }}</span>
        </button>
      </div>

      <p
        v-if="!constraint"
        class="rounded-md bg-surface-muted px-2.5 py-2 text-caption-sm leading-relaxed text-fg-secondary"
      >
        {{ t("spaces.publishing.schedule.unsupportedHint") }}
      </p>

      <template v-else>
        <div class="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            class="rounded-md bg-surface-control px-2 py-1 text-caption-sm text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            @click="pickRelativeHours(Math.max(2, Math.ceil(constraint.minAheadMinutes / 60)))"
          >
            {{
              t("spaces.publishing.schedule.inHours", {
                hours: Math.max(2, Math.ceil(constraint.minAheadMinutes / 60)),
              })
            }}
          </button>
          <button
            type="button"
            class="rounded-md bg-surface-control px-2 py-1 text-caption-sm text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            @click="pickPresetHour(0, 20)"
          >
            {{ t("spaces.publishing.schedule.tonight20") }}
          </button>
          <button
            type="button"
            class="rounded-md bg-surface-control px-2 py-1 text-caption-sm text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            @click="pickPresetHour(1, 9)"
          >
            {{ t("spaces.publishing.schedule.tomorrow09") }}
          </button>
        </div>

        <label class="block space-y-1">
          <span class="text-caption-sm text-fg-tertiary">
            {{ t("spaces.publishing.schedule.customTime") }}
          </span>
          <UiInput
            v-model="inputValue"
            size="sm"
            type="datetime-local"
            :min="minInputValue"
            :max="maxInputValue"
            class="bg-surface-canvas tabular-nums"
          />
        </label>

        <p class="text-caption-sm text-fg-tertiary tabular-nums">
          {{
            t("spaces.publishing.schedule.windowHint", {
              minutes: constraint.minAheadMinutes,
              days: constraint.maxAheadDays,
            })
          }}
        </p>

        <div v-if="selectedCount > 1 && scheduledAt" class="border-t border-stroke-divider pt-2">
          <UiButton
            size="sm"
            variant="secondary"
            class="w-full justify-center"
            @click="
              emit('applyToAll', scheduledAt);
              open = false;
            "
          >
            {{ t("spaces.publishing.schedule.applyToSupported") }}
          </UiButton>
        </div>
      </template>
    </div>
  </UiPopover>
</template>
