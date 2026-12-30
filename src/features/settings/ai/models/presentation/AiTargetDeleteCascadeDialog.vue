<script setup lang="ts">
import { TriangleAlert } from "@lucide/vue";
import { reactive, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { RoutingSlotKey } from "../../../../../foundation/ai/ai-execution";
import type { ExecutionTargetOption } from "../../../../../foundation/ai/ai-target-collection";
import { parseTargetKey } from "../../../../../foundation/ai/target-key";
import type { TaskTarget } from "../../../../../shared/contracts/generated/ai/TaskTarget";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../../shared/ui/UiDialog.vue";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  targetName: string;
  affectedSlots: readonly RoutingSlotKey[];
  slotReplacementOptions: Partial<Record<RoutingSlotKey, readonly ExecutionTargetOption[]>>;
  busy: boolean;
}>();
const emit = defineEmits<{ confirm: [replacements: Partial<Record<RoutingSlotKey, TaskTarget | null>>] }>();
const { t } = useI18n();
const CLEAR_VALUE = "__clear__";
const selectedBySlot = reactive<Partial<Record<RoutingSlotKey, string>>>({});

function optionsForSlot(slot: RoutingSlotKey) {
  const compatible = props.slotReplacementOptions[slot] ?? [];
  return [
    { value: CLEAR_VALUE, label: t("settings.ai.models.deleteCascade.clearSlots") },
    ...compatible.map(({ value, label }) => ({ value, label })),
  ];
}

watch(
  () => [open.value, props.affectedSlots, props.slotReplacementOptions] as const,
  ([isOpen, slots, optionMap]) => {
    if (!isOpen) return;
    for (const slot of slots) {
      const compatible = optionMap[slot] ?? [];
      selectedBySlot[slot] = compatible[0]?.value ?? CLEAR_VALUE;
    }
  },
  { immediate: true },
);

function confirmDelete() {
  if (props.busy) return;
  const replacements: Partial<Record<RoutingSlotKey, TaskTarget | null>> = {};
  for (const slot of props.affectedSlots) {
    const selected = selectedBySlot[slot] ?? CLEAR_VALUE;
    replacements[slot] = selected === CLEAR_VALUE ? null : (parseTargetKey(selected) ?? null);
  }
  emit("confirm", replacements);
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="t('settings.ai.models.deleteCascade.title', { name: targetName })"
    :description="t('settings.ai.models.deleteCascade.description')"
  >
    <div class="space-y-4">
      <div class="rounded-lg border border-stroke-warning/30 bg-surface-warning-subtle px-3 py-2.5">
        <div class="flex items-start gap-2 text-caption text-fg-warning">
          <TriangleAlert class="mt-0.5 size-4 shrink-0" :stroke-width="1.75" aria-hidden="true" />
          <div class="min-w-0 flex-1 space-y-1">
            <p class="font-medium">{{ t("settings.ai.models.deleteCascade.affectedHeading") }}</p>
            <ul class="list-disc space-y-0.5 pl-4">
              <li v-for="slot in affectedSlots" :key="slot">
                {{ t(`settings.routing.routes.${slot}.label`) }}
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div class="space-y-3">
        <div v-for="slot in affectedSlots" :key="slot" class="space-y-1.5">
          <span class="block text-caption font-medium text-fg-secondary">
            {{
              affectedSlots.length > 1
                ? t(`settings.routing.routes.${slot}.label`)
                : t("settings.ai.models.deleteCascade.replacementLabel")
            }}
          </span>
          <UiSelect
            :model-value="selectedBySlot[slot] ?? CLEAR_VALUE"
            :label="
              affectedSlots.length > 1
                ? t(`settings.routing.routes.${slot}.label`)
                : t('settings.ai.models.deleteCascade.replacementLabel')
            "
            :options="optionsForSlot(slot)"
            :disabled="busy"
            :data-testid="`cascade-replacement-${slot}`"
            @update:model-value="selectedBySlot[slot] = $event"
          />
        </div>
      </div>
    </div>

    <template #footer>
      <UiButton variant="ghost" :disabled="busy" @click="open = false">{{ t("common.cancel") }}</UiButton>
      <UiButton variant="danger" :disabled="busy" data-testid="cascade-delete-confirm" @click="confirmDelete">
        {{ t("settings.ai.models.deleteCascade.confirmAction") }}
      </UiButton>
    </template>
  </UiDialog>
</template>
