<script setup lang="ts">
import { useI18n } from "vue-i18n";

import AiExecutionSourceLabel from "../../ai/presentation/AiExecutionSourceLabel.vue";
import type { GroundedDocumentProvenance } from "../../model/knowledge/derivation-provenance";
import { groundedCitationPeekTarget } from "../../model/knowledge/grounded-citation";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import { useSpaceStore } from "../../session/space-store";
import SpaceDerivationSources from "./SpaceDerivationSources.vue";

defineProps<{ provenance: GroundedDocumentProvenance }>();
const { d, t } = useI18n();
const store = useSpaceStore();

function canOpen(citation: GroundedCitation) {
  return groundedCitationPeekTarget(citation) !== undefined;
}

function openCitation(citation: GroundedCitation) {
  const target = groundedCitationPeekTarget(citation);
  if (target) store.openSource(target);
}
</script>

<template>
  <div class="space-y-4">
    <div class="space-y-1 text-caption text-fg-secondary">
      <p>
        <AiExecutionSourceLabel :source="provenance.executionSource" />
      </p>
      <p class="text-fg-tertiary">{{ d(provenance.createdAt, "short") }}</p>
    </div>
    <SpaceDerivationSources :sources="provenance.sources" />
    <div v-if="provenance.citations.length">
      <h4 class="mb-2 text-caption-sm font-medium text-fg-tertiary">
        {{ t("spaces.creation.shared.citations", { count: provenance.citations.length }) }}
      </h4>
      <ul class="space-y-2">
        <li
          v-for="citation in provenance.citations"
          :key="`${citation.index}:${citation.sourceRevision}:${citation.quote}`"
        >
          <button
            v-if="canOpen(citation)"
            type="button"
            class="flex w-full cursor-pointer items-start gap-2 rounded-md border-l-2 border-stroke-divider py-1 pr-1.5 pl-2 text-left text-caption text-fg-secondary transition-colors hover:border-fg-accent hover:bg-surface-control/60 focus-visible:outline-2 focus-visible:outline-stroke-focus"
            @click="openCitation(citation)"
          >
            <span
              class="mt-0.5 inline-flex min-w-4.5 shrink-0 items-center justify-center rounded bg-surface-accent-subtle px-1 py-px text-[10px] leading-tight font-medium text-fg-accent tabular-nums"
            >
              {{ citation.index }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="font-medium text-fg-primary">{{ citation.nodeTitle }}</span> —
              <span class="line-clamp-3">{{ citation.quote }}</span>
            </span>
          </button>
          <div
            v-else
            class="flex items-start gap-2 border-l-2 border-stroke-divider py-1 pl-2 text-caption text-fg-secondary"
          >
            <span
              class="mt-0.5 inline-flex min-w-4.5 shrink-0 items-center justify-center rounded bg-surface-control px-1 py-px text-[10px] leading-tight font-medium text-fg-tertiary tabular-nums"
            >
              {{ citation.index }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="font-medium text-fg-primary">{{ citation.nodeTitle }}</span> —
              <span class="line-clamp-3">{{ citation.quote }}</span>
            </span>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>
