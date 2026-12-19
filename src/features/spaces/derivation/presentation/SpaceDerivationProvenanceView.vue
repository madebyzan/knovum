<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { GeneratedVideoProvenance } from "../../../../shared/contracts/generated/spaces/GeneratedVideoProvenance";
import type { VisualizationProvenance } from "../../../../shared/contracts/generated/spaces/VisualizationProvenance";
import UiExpandableText from "../../../../shared/ui/UiExpandableText.vue";
import AiExecutionSourceLabel from "../../ai/presentation/AiExecutionSourceLabel.vue";
import SpaceDerivationSources from "./SpaceDerivationSources.vue";

const props = defineProps<{ provenance: VisualizationProvenance | GeneratedVideoProvenance }>();
const { d } = useI18n();

const description = computed(() =>
  "intent" in props.provenance ? props.provenance.intent : props.provenance.prompt,
);
const summaryLine = computed(() => {
  const date = d(props.provenance.createdAt, "short");
  if ("intent" in props.provenance) {
    return `${props.provenance.aspectRatio} · ${date}`;
  }
  return `${props.provenance.aspectRatio} · ${props.provenance.durationSeconds}s · ${date}`;
});
</script>

<template>
  <div class="space-y-3 text-caption">
    <div class="space-y-1.5">
      <div class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-caption-sm">
        <span class="font-medium text-fg-secondary">
          <AiExecutionSourceLabel :source="provenance.executionSource" />
        </span>
        <span class="text-fg-tertiary tabular-nums">{{ summaryLine }}</span>
      </div>
      <UiExpandableText
        v-if="description"
        :text="description"
        :clamp-lines="3"
        class="text-caption leading-relaxed text-fg-secondary"
      />
    </div>
    <SpaceDerivationSources :sources="provenance.sources" />
  </div>
</template>
