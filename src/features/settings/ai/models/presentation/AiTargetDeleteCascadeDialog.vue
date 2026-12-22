<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { ExecutionTargetOption, RoutingSlotKey } from "../../../../../foundation/ai/ai-execution";
import { parseTargetKey } from "../../../../../foundation/ai/target-key";
import type { TaskTarget } from "../../../../../shared/contracts/generated/ai/TaskTarget";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../../shared/ui/UiDialog.vue";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  targetName: string;
  affectedSlots: readonly RoutingSlotKey[];
  replacementOptions: readonly ExecutionTargetOption[];
  busy: boolean;
}>();
const emit = defineEmits<{ confirm: [replacement: TaskTarget | null] }>();
const { t } = useI18n();
const CLEAR_VALUE = "__clear__";
const selectedKey = shallowRef<string>(CLEAR_VALUE);

watch(
  () => [open.value, props.replacementOptions] as const,
  ([isOpen, options]) => {
    if (!isOpen) return;
    selectedKey.value = options[0]?.value ?? CLEAR_VALUE;
  },
  { immediate: true },
);

const selectOptions = computed(() => [
  { value: CLEAR_VALUE, label: t("settings.ai.models.deleteCascade.clearSlots") },
  ...props.replacementOptions.map(({ value, label }) => ({ value, label })),
]);

function confirmDelete() {
  if (props.busy) return;
  const replacement = selectedKey.value === CLEAR_VALUE ? null : (parseTargetKey(selectedKey.value) ?? null);
  emit("confirm", replacement);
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
          <AlertTriangle class="mt-0.5 size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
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

      <div class="space-y-1.5">
        <span class="block text-caption font-medium text-fg-secondary">
          {{ t("settings.ai.models.deleteCascade.replacementLabel") }}
        </span>
        <UiSelect
          v-model="selectedKey"
          :label="t('settings.ai.models.deleteCascade.replacementLabel')"
          :options="selectOptions"
          :disabled="busy"
        />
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
