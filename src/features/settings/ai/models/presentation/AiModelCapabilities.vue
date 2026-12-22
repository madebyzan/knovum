<script setup lang="ts">
import { Check, CircleAlert, Info } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { purposesUnsupportedByModel, routingDefaultsKey } from "../../../../../foundation/ai/ai-execution";
import type { ChatModelTrait } from "../../../../../shared/contracts/generated/ai/ChatModelTrait";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import {
  catalogModelShape,
  SELECTABLE_CHAT_TRAITS,
  SELECTABLE_MODEL_KINDS,
} from "../capability-presentation";

const kind = defineModel<ModelKind>("kind", { required: true });
const traits = defineModel<ChatModelTrait[]>("traits", { required: true });
const props = defineProps<{
  allowedKinds: readonly ModelKind[];
  spec?: ModelSpec | undefined;
  defaultPurposes?: readonly RoutingPurpose[] | undefined;
}>();
const { t, locale } = useI18n();

const offeredKinds = computed(() =>
  SELECTABLE_MODEL_KINDS.filter(({ value }) => props.allowedKinds.includes(value)).map((choice) => ({
    value: choice.value,
    icon: choice.icon,
    label: t(choice.labelKey),
  })),
);

const offeredTraits = computed(() =>
  SELECTABLE_CHAT_TRAITS.map((choice) => ({
    value: choice.value,
    icon: choice.icon,
    label: t(choice.labelKey),
  })),
);

const catalogued = computed(() => catalogModelShape(props.spec, props.allowedKinds));

const canMatchCatalog = computed(() => {
  const shape = catalogued.value;
  if (!shape) return false;
  if (shape.kind !== kind.value) return true;
  if (shape.traits.length !== traits.value.length) return true;
  return shape.traits.some((trait) => !traits.value.includes(trait));
});

function selectKind(next: ModelKind) {
  kind.value = next;
  if (next !== "chat") {
    traits.value = [];
  }
}

function toggleTrait(trait: ChatModelTrait) {
  if (kind.value !== "chat") return;
  traits.value = traits.value.includes(trait)
    ? traits.value.filter((item) => item !== trait)
    : [...traits.value, trait];
}

function matchCatalog() {
  const shape = catalogued.value;
  if (!shape) return;
  kind.value = shape.kind;
  traits.value = [...shape.traits];
}

function formatNames(values: readonly string[]) {
  return new Intl.ListFormat(locale.value, { type: "conjunction" }).format(values);
}

const kindMismatch = computed(() => catalogued.value !== undefined && catalogued.value.kind !== kind.value);

const releasedPurposeNames = computed(() => {
  const purposes = purposesUnsupportedByModel(props.defaultPurposes ?? [], {
    kind: kind.value,
    traits: traits.value,
  });
  if (!purposes.length) return undefined;
  return formatNames(
    purposes.map((purpose) => t(`settings.routing.routes.${routingDefaultsKey(purpose)}.label`)),
  );
});

function chipClass(active: boolean) {
  if (active) return "bg-surface-accent-subtle text-fg-accent";
  return "bg-surface-control/60 text-fg-secondary hover:bg-surface-control hover:text-fg-primary";
}
</script>

<template>
  <section class="min-w-0 space-y-4">
    <div>
      <div class="flex items-center justify-between gap-2">
        <p class="text-caption font-medium text-fg-secondary">
          {{ t("settings.ai.models.kinds.label") }}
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
        class="mt-1.5 grid grid-cols-3 gap-1.5"
        role="radiogroup"
        :aria-label="t('settings.ai.models.kinds.label')"
      >
        <button
          v-for="option in offeredKinds"
          :key="option.value"
          type="button"
          role="radio"
          :data-testid="`model-kind-${option.value}`"
          :aria-checked="kind === option.value"
          class="rounded-control flex min-w-0 items-center gap-2 px-2.5 py-2 text-left transition-[color,background-color] duration-100 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stroke-focus"
          :class="chipClass(kind === option.value)"
          @click="selectKind(option.value)"
        >
          <component :is="option.icon" class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate text-caption font-medium">{{ option.label }}</span>
        </button>
      </div>
    </div>

    <div v-if="kind === 'chat'">
      <p class="text-caption font-medium text-fg-secondary">
        {{ t("settings.ai.models.traits.label") }}
      </p>
      <div
        class="mt-1.5 grid grid-cols-3 gap-1.5"
        role="group"
        :aria-label="t('settings.ai.models.traits.label')"
      >
        <button
          v-for="trait in offeredTraits"
          :key="trait.value"
          type="button"
          :data-testid="`model-trait-${trait.value}`"
          :aria-pressed="traits.includes(trait.value)"
          class="rounded-control flex min-w-0 items-center gap-2 px-2.5 py-2 text-left transition-[color,background-color] duration-100 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stroke-focus"
          :class="chipClass(traits.includes(trait.value))"
          @click="toggleTrait(trait.value)"
        >
          <component :is="trait.icon" class="size-4 shrink-0" :stroke-width="1.8" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate text-caption font-medium">{{ trait.label }}</span>
          <Check
            v-if="traits.includes(trait.value)"
            class="size-3.5 shrink-0"
            :stroke-width="2.4"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>

    <p
      v-if="kindMismatch && catalogued"
      data-testid="capability-unsupported"
      class="flex items-start gap-1.5 text-caption text-fg-warning"
      role="status"
    >
      <CircleAlert class="mt-px size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
      <span class="min-w-0">{{
        t("settings.ai.models.capabilities.notInCatalog", {
          capabilities: t(`settings.ai.models.kinds.${kind}`),
        })
      }}</span>
    </p>
    <p
      v-if="releasedPurposeNames"
      data-testid="capability-releases-defaults"
      class="flex items-start gap-1.5 text-caption text-fg-secondary"
      role="status"
    >
      <Info class="mt-px size-3.5 shrink-0" :stroke-width="1.8" aria-hidden="true" />
      <span class="min-w-0">{{
        t("settings.ai.models.capabilities.releasesDefaults", { purposes: releasedPurposeNames })
      }}</span>
    </p>
  </section>
</template>
