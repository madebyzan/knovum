<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onMounted, watch, type HTMLAttributes } from "vue";
import { useI18n } from "vue-i18n";

import { availableExecutionTargets, defaultExecutionTarget } from "../../../../foundation/ai/ai-execution";
import { openAiSettings } from "../../../../foundation/ai/ai-settings-navigation";
import { useAiSettingsStore } from "../../../../foundation/ai/ai-settings-store";
import { useExecutionCatalogQuery } from "../../../../foundation/ai/use-execution-catalog-query";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { RoutingPurpose } from "../../../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";

const props = withDefaults(
  defineProps<{
    purpose: RoutingPurpose;
    disabled?: boolean | undefined;
    compact?: boolean | undefined;
    showWhenSingle?: boolean | undefined;
    /** Nothing to choose: the surface's own notice already explains what is missing. */
    showWhenEmpty?: boolean | undefined;
    /** `ghost` sits in a composer toolbar: no box of its own, only a hover wash. */
    ghost?: boolean | undefined;
    class?: HTMLAttributes["class"];
  }>(),
  {
    showWhenSingle: true,
    showWhenEmpty: true,
  },
);
const target = defineModel<TaskTarget | undefined>();
const { t } = useI18n();
const store = useAiSettingsStore();
const catalog = useExecutionCatalogQuery({ detectInstallations: false });
const { settings, ready, loadError } = storeToRefs(store);
const options = computed(() =>
  availableExecutionTargets(settings.value, props.purpose).map((option) =>
    Object.assign({}, option, {
      label:
        option.target.type === "agent"
          ? (catalog.data.value?.agents.find(
              ({ kind }) => option.target.type === "agent" && kind === option.target.runtimeKind,
            )?.displayName ?? option.label)
          : option.label,
      description: t(option.target.type === "model" ? "ai.target.modelApi" : "ai.target.desktopAgent"),
    }),
  ),
);
const value = computed(() => (target.value ? JSON.stringify(target.value) : ""));
const showSelect = computed(
  () => props.showWhenSingle || !ready.value || Boolean(loadError.value) || options.value.length !== 1,
);
const showField = computed(
  () =>
    (props.showWhenEmpty || !ready.value || options.value.length !== 0 || Boolean(loadError.value)) &&
    (Boolean(loadError.value) ||
      showSelect.value ||
      (!props.compact && ready.value && options.value.length === 0)),
);

function isSelectableExecutionTarget(encodedTarget: string): boolean {
  return options.value.some((option) => option.value === encodedTarget);
}

function selectTarget(selectedValue: string) {
  const selected = options.value.find((option) => option.value === selectedValue);
  if (!selected) throw new Error("AI execution target is unavailable");
  target.value = { ...selected.target };
}

function currentTargetIsSelectable(): boolean {
  return target.value !== undefined && isSelectableExecutionTarget(JSON.stringify(target.value));
}

function resolveConfiguredTarget(): TaskTarget | undefined {
  const configured = defaultExecutionTarget(settings.value, props.purpose) ?? undefined;
  if (!configured) return;
  return isSelectableExecutionTarget(JSON.stringify(configured)) ? configured : undefined;
}

function synchronizeTarget() {
  if (!ready.value || currentTargetIsSelectable()) return;
  target.value = resolveConfiguredTarget();
}

async function load() {
  await store.ensureLoaded();
}

watch([ready, options, () => props.purpose], synchronizeTarget, { immediate: true });

onMounted(load);
</script>

<template>
  <div v-if="showField" :class="[props.class, compact && 'flex min-w-0 items-center gap-1']">
    <div
      v-if="loadError"
      :class="
        compact
          ? 'flex items-center gap-2 text-caption text-fg-danger'
          : 'space-y-2 rounded-md border border-stroke-danger/30 bg-surface-danger-subtle p-3'
      "
    >
      <p :class="compact ? 'truncate' : 'text-label font-medium'">
        {{ t("ai.configuration.unavailable") }}
      </p>
      <p v-if="!compact" class="text-caption wrap-break-word text-fg-secondary">
        {{ getErrorMessage(loadError) }}
      </p>
      <UiButton size="sm" variant="secondary" @click="load">{{ t("common.retry") }}</UiButton>
    </div>
    <template v-else-if="compact">
      <UiSelect
        v-if="showSelect"
        :model-value="value"
        :label="t('ai.target.label')"
        :options="options"
        :disabled="disabled || !ready || Boolean(loadError) || options.length === 0"
        :placeholder="t('ai.target.none')"
        size="sm"
        :class="[
          'min-w-0 flex-1',
          ghost &&
            'border-transparent bg-transparent px-1.5 shadow-none hover:border-transparent hover:bg-surface-control-hover',
        ]"
        @update:model-value="selectTarget"
      />
    </template>
    <div
      v-else-if="ready && options.length === 0"
      class="space-y-2 rounded-md border border-stroke-default/70 bg-surface-panel/60 p-3"
    >
      <div class="space-y-0.5">
        <p class="text-label font-medium text-fg-primary">{{ t("ai.unavailable.title") }}</p>
        <p class="text-caption leading-relaxed text-fg-secondary">
          {{ t("ai.unavailable.description") }}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UiButton size="sm" variant="secondary" @click="openAiSettings('aiProviders')">
          {{ t("ai.configuration.open") }}
        </UiButton>
      </div>
    </div>
    <label v-else-if="showSelect" class="block space-y-1.5 text-label font-medium">
      {{ t("ai.target.label") }}
      <UiSelect
        :model-value="value"
        :label="t('ai.target.label')"
        :options="options"
        :disabled="disabled || !ready || Boolean(loadError) || options.length === 0"
        :placeholder="t('ai.target.none')"
        @update:model-value="selectTarget"
      />
    </label>
  </div>
</template>
