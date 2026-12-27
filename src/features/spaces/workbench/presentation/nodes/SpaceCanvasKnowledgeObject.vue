<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiBadge from "../../../../../shared/ui/UiBadge.vue";
import { knowledgeObjectIcon } from "../../../canvas/host/presentation/node-icon";
import {
  extractKnowledgeObjectContent,
  knowledgeObjectAccent,
  knowledgeObjectStatusVariant,
  knowledgeObjectTypeLabel,
  localizedKnowledgeFieldLabel,
} from "../../../model/knowledge/object-presentation";
import type { SpaceKnowledgeObjectPayload } from "../../../model/nodes/node-payload";
import SpaceCanvasNodeStatus from "./SpaceCanvasNodeStatus.vue";

const props = defineProps<{
  id: string;
  data: SpaceKnowledgeObjectPayload;
}>();

const { t } = useI18n();

const accent = computed(() => knowledgeObjectAccent(props.data.objectTypeId));
const icon = computed(() => knowledgeObjectIcon(props.data.objectTypeId));
const typeLabel = computed(() => knowledgeObjectTypeLabel(props.data.objectTypeId, t));
const statusLabel = computed(() => t(`spaces.knowledge.status.labels.${props.data.status}`));
const statusVariant = computed(() => knowledgeObjectStatusVariant(props.data.status));
const content = computed(() => extractKnowledgeObjectContent(props.data));
const displayTitle = computed(() => props.data.title.trim() || typeLabel.value);
const metaLine = computed(() => {
  const firstExtra = content.value.extraProperties[0];
  if (!firstExtra) return "";
  const label = localizedKnowledgeFieldLabel(
    { key: firstExtra.key, label: firstExtra.key },
    props.data.objectTypeId,
    t,
  );
  return `${label} · ${firstExtra.value}`;
});
</script>

<template>
  <div class="pointer-events-none flex size-full min-h-0 flex-col">
    <div class="h-0.75 w-full shrink-0" :class="accent.barClass" aria-hidden="true" />
    <div class="flex min-h-0 flex-1 flex-col px-3.5 pt-2.5 pb-3">
      <header class="flex shrink-0 items-center gap-1.5">
        <span
          class="inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-caption-sm font-medium"
          :class="accent.chipClass"
        >
          <component :is="icon" class="size-3 shrink-0" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ typeLabel }}</span>
        </span>
        <UiBadge size="sm" :variant="statusVariant" class="h-5">
          {{ statusLabel }}
        </UiBadge>
        <div class="flex-1" />
        <SpaceCanvasNodeStatus :id="id" :data="data" />
      </header>

      <h3 class="mt-2 line-clamp-2 shrink-0 text-body leading-snug font-semibold text-fg-primary">
        {{ displayTitle }}
      </h3>

      <p
        v-if="content.primaryText"
        class="mt-2 min-h-0 flex-1 overflow-hidden border-t border-stroke-divider pt-2 text-caption leading-relaxed whitespace-pre-wrap text-fg-secondary"
      >
        {{ content.primaryText }}
      </p>

      <footer
        v-if="metaLine"
        class="mt-2 shrink-0 truncate border-t border-stroke-divider pt-1.5 text-caption-sm text-fg-tertiary"
      >
        {{ metaLine }}
      </footer>
    </div>
  </div>
</template>
