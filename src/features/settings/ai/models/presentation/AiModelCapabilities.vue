<script setup lang="ts">
import { Check, CircleAlert, Info } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { purposesWithoutCapability, routingDefaultsKey } from "../../../../../foundation/ai/ai-execution";
import type { ExecutionCapability } from "../../../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import { catalogCapabilities, SELECTABLE_CAPABILITIES } from "../capability-presentation";

const capabilities = defineModel<ExecutionCapability[]>({ required: true });
const props = defineProps<{
  allowedCapabilities: readonly ExecutionCapability[];
  spec?: ModelSpec | undefined;
  defaultPurposes?: readonly RoutingPurpose[] | undefined;
  showErrors?: boolean | undefined;
}>();
const { t, locale } = useI18n();

const offered = computed(() =>
  SELECTABLE_CAPABILITIES.filter(({ value }) => props.allowedCapabilities.includes(value)).map((choice) => ({
    value: choice.value,
    icon: choice.icon,
    label: t(choice.labelKey),
  })),
);
const catalogued = computed(() => catalogCapabilities(props.spec, props.allowedCapabilities));
const selected = computed(() => capabilities.value);
const isLimited = (capability: ExecutionCapability) =>
  catalogued.value !== undefined && !catalogued.value.includes(capability);

function toggle(capability: ExecutionCapability) {
  capabilities.value = selected.value.includes(capability)
    ? selected.value.filter((value) => value !== capability)
    : [...selected.value, capability];
}

function isSelectable(capability: ExecutionCapability) {
  return SELECTABLE_CAPABILITIES.some(({ value }) => value === capability);
}
const catalogChoices = computed(() => catalogued.value ?? []);
const canMatchCatalog = computed(() => {
  const choices = catalogChoices.value;
  const chosen = selected.value.filter(isSelectable);
  return (
    choices.length > 0 &&
    (choices.length !== chosen.length || choices.some((value) => !selected.value.includes(value)))
  );
});

/** Re-checking the catalog keeps capabilities this editor does not offer, such as embedding. */
function matchCatalog() {
  const kept = selected.value.filter((value) => !isSelectable(value));
  capabilities.value = [...catalogChoices.value, ...kept];
}

function formatNames(values: readonly string[]) {
  return new Intl.ListFormat(locale.value, { type: "conjunction" }).format(values);
}

const unsupportedNames = computed(() => {
  const names = offered.value
    .filter(({ value }) => isLimited(value) && selected.value.includes(value))
    .map(({ label }) => label);
  return names.length ? formatNames(names) : undefined;
});
const releasedPurposeNames = computed(() => {
  const purposes = purposesWithoutCapability(props.defaultPurposes ?? [], selected.value);
  if (!purposes.length) return undefined;
  return formatNames(
    purposes.map((purpose) => t(`settings.routing.routes.${routingDefaultsKey(purpose)}.label`)),
  );
});

function chipClass(capability: ExecutionCapability) {
  if (selected.value.includes(capability)) return "bg-surface-accent-subtle text-fg-accent";
  return "bg-surface-control/60 text-fg-secondary hover:bg-surface-control hover:text-fg-primary";
}
</script>

<template>
  <section class="min-w-0">
    <div class="flex items-center justify-between gap-2">
      <p class="text-caption font-medium text-fg-secondary">
        {{ t("settings.ai.models.capabilities.label") }}
      </p>
      <button
        v-if="canMatchCatalog"
        type="button"
        class="rounded-sm px-1 py-0.5 text-caption text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        @click="matchCatalog"
      >
        {{ t("settings.ai.models.capabilities.matchCatalog") }}
      </button>
    </div>
    <div
      class="mt-1.5 grid grid-cols-2 gap-1.5"
      role="group"
      :aria-label="t('settings.ai.models.capabilities.label')"
    >
      <button
        v-for="capability in offered"
        :key="capability.value"
        type="button"
        :data-testid="`capability-${capability.value}`"
        :aria-pressed="selected.includes(capability.value)"
        :disabled="isLimited(capability.value) && !selected.includes(capability.value)"
        :title="
          isLimited(capability.value) && !selected.includes(capability.value)
            ? t('settings.ai.models.capabilities.notInCatalogHint')
            : undefined
        "
        class="rounded-control flex min-w-0 items-center gap-2 px-2.5 py-2 text-left transition-[color,background-color] duration-100 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stroke-focus disabled:cursor-not-allowed disabled:opacity-40"
        :class="chipClass(capability.value)"
        @click="toggle(capability.value)"
      >
        <component :is="capability.icon" class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate text-caption font-medium">{{ capability.label }}</span>
        <Check
          v-if="selected.includes(capability.value) && !isLimited(capability.value)"
          class="size-3.5 shrink-0"
          :stroke-width="2.4"
          aria-hidden="true"
        />
        <CircleAlert
          v-else-if="selected.includes(capability.value)"
          class="size-3.5 shrink-0 text-fg-warning"
          :stroke-width="2"
          aria-hidden="true"
        />
      </button>
    </div>
    <p
      v-if="unsupportedNames"
      data-testid="capability-unsupported"
      class="mt-2 flex items-start gap-1.5 text-caption text-fg-warning"
      role="status"
    >
      <CircleAlert class="mt-px size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
      <span class="min-w-0">{{
        t("settings.ai.models.capabilities.notInCatalog", { capabilities: unsupportedNames })
      }}</span>
    </p>
    <p
      v-if="releasedPurposeNames"
      data-testid="capability-releases-defaults"
      class="mt-2 flex items-start gap-1.5 text-caption text-fg-secondary"
      role="status"
    >
      <Info class="mt-px size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
      <span class="min-w-0">{{
        t("settings.ai.models.capabilities.releasesDefaults", { purposes: releasedPurposeNames })
      }}</span>
    </p>
    <p v-if="showErrors && !selected.length" class="mt-2 text-caption text-fg-danger" role="alert">
      {{ t("settings.ai.models.capabilities.required") }}
    </p>
  </section>
</template>
