<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { VideoAudioMode } from "../../../../../shared/contracts/generated/ai/VideoAudioMode";
import UiSpinner from "../../../../../shared/ui/UiSpinner.vue";
import SettingsLoadFailure from "../../../presentation/SettingsLoadFailure.vue";
import { buildModelSpecLines, PROVENANCE_LABEL_KEYS } from "../model-spec-presentation";

const AUDIO_MODE_KEYS: Record<VideoAudioMode, string> = {
  always: "settings.ai.models.spec.audio.always",
  optional: "settings.ai.models.spec.audio.optional",
  none: "settings.ai.models.spec.audio.none",
};

const props = defineProps<{
  kind: ModelKind;
  spec?: ModelSpec | undefined;
  pending: boolean;
  failure?: Error | undefined;
}>();
defineEmits<{ retry: [] }>();
const { t, locale } = useI18n();
const open = shallowRef(false);

/** A model that only reads is shown no picture or clip contract it does not generate. */
const lines = computed(() => {
  if (!props.spec) return [];
  return buildModelSpecLines(props.spec, props.kind, {
    referencesLabel: t("settings.ai.models.spec.references.label"),
    references: (count) => t("settings.ai.models.spec.references.count", { count }),
    perImageSize: (size) => t("settings.ai.models.spec.perImageSize", { size }),
    framesLabel: t("settings.ai.models.spec.frames"),
    durationsLabel: t("settings.ai.models.spec.durations.label"),
    durationSeconds: (seconds) => t("settings.ai.models.spec.durations.seconds", { seconds }),
    resolutionsLabel: t("settings.ai.models.spec.resolutions"),
    qualitiesLabel: t("settings.ai.models.spec.qualities"),
    audioLabel: t("settings.ai.models.spec.audio.label"),
    audioMode: (mode) => t(AUDIO_MODE_KEYS[mode]),
    pricingLabel: t("settings.ai.models.spec.pricing"),
    textPricing: (input, output) =>
      t("ai.pricing.textRateTooltip", {
        input: input.toLocaleString(locale.value),
        output: output.toLocaleString(locale.value),
      }),
    perRequestPricing: (count) =>
      t("ai.pricing.perRequestRate", { count: count.toLocaleString(locale.value) }),
    perSecondPricing: (count) => t("ai.pricing.perSecondRate", { count: count.toLocaleString(locale.value) }),
    fromCreditsPricing: (count) => t("ai.pricing.fromCredits", { count: count.toLocaleString(locale.value) }),
    fromPerSecondPricing: (count) =>
      t("ai.pricing.fromPerSecondRate", { count: count.toLocaleString(locale.value) }),
  });
});
const provenanceLabel = computed(() => (props.spec ? t(PROVENANCE_LABEL_KEYS[props.spec.provenance]) : ""));
const visible = computed(() => props.pending || Boolean(props.failure) || lines.value.length > 0);
</script>

<template>
  <section v-if="visible" class="min-w-0">
    <div v-if="pending" class="flex items-center gap-2 text-caption text-fg-secondary" role="status">
      <UiSpinner size="sm" />{{ t("settings.ai.models.spec.checking") }}
    </div>
    <SettingsLoadFailure
      v-else-if="failure"
      :message="failure ? getErrorMessage(failure) : ''"
      :can-reset="false"
      @retry="$emit('retry')"
    />
    <template v-else>
      <button
        type="button"
        data-testid="model-spec-toggle"
        :aria-expanded="open"
        class="group flex w-full min-w-0 items-center gap-1.5 rounded-sm py-0.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stroke-focus"
        @click="open = !open"
      >
        <ChevronRight
          class="size-3.5 shrink-0 text-fg-tertiary transition-transform duration-150 group-hover:text-fg-secondary"
          :class="open && 'rotate-90'"
          :stroke-width="1.75"
          aria-hidden="true"
        />
        <span class="text-caption font-medium text-fg-secondary group-hover:text-fg-primary">{{
          t("settings.ai.models.spec.title")
        }}</span>
      </button>
      <dl
        v-if="open"
        class="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 pr-1 pl-5"
        data-testid="model-spec-detail"
      >
        <div v-if="provenanceLabel" class="contents" data-testid="model-spec-provenance">
          <dt class="text-caption-sm whitespace-nowrap text-fg-tertiary">
            {{ t("settings.ai.models.spec.provenance.label") }}
          </dt>
          <dd class="flex min-w-0 items-center gap-1 text-caption-sm text-fg-secondary">
            <span class="min-w-0 truncate" :title="provenanceLabel">{{ provenanceLabel }}</span>
          </dd>
        </div>
        <div v-for="line in lines" :key="line.key" class="contents" :data-testid="`model-spec-${line.key}`">
          <dt class="text-caption-sm whitespace-nowrap text-fg-tertiary">{{ line.label }}</dt>
          <dd class="flex min-w-0 items-center gap-1 text-caption-sm text-fg-secondary">
            <component
              :is="line.icon"
              v-if="line.icon"
              class="size-3 shrink-0 text-fg-tertiary"
              :stroke-width="1.75"
              aria-hidden="true"
            />
            <span class="min-w-0 truncate" :title="line.value">{{ line.value }}</span>
          </dd>
        </div>
      </dl>
    </template>
  </section>
</template>
