<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { knowledgeObjectIcon } from "../../../canvas/host/presentation/node-icon";
import {
  extractKnowledgeObjectContent,
  knowledgeObjectAccent,
  knowledgeObjectStatusDotClass,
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
const statusDotClass = computed(() => knowledgeObjectStatusDotClass(props.data.status));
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
  <div class="pointer-events-none flex size-full min-h-0 flex-col px-3.5 py-3">
    <header class="flex shrink-0 items-center gap-2">
      <span class="inline-flex min-w-0 items-center gap-1.5 text-caption-sm font-medium text-fg-secondary">
        <component
          :is="icon"
          class="size-3.25 shrink-0"
          :class="accent.iconClass"
          :stroke-width="1.75"
          aria-hidden="true"
        />
        <span class="truncate">{{ typeLabel }}</span>
      </span>
      <span class="ml-auto inline-flex shrink-0 items-center gap-1.5 text-caption-sm text-fg-tertiary">
        <span class="size-1.5 shrink-0 rounded-full" :class="statusDotClass" aria-hidden="true" />
        <span>{{ statusLabel }}</span>
      </span>
      <SpaceCanvasNodeStatus :id="id" :data="data" />
    </header>

    <h3
      class="mt-2 line-clamp-2 shrink-0 text-body leading-snug font-semibold tracking-title text-fg-primary"
    >
      {{ displayTitle }}
    </h3>

    <p
      v-if="content.primaryText"
      class="mt-2.5 min-h-0 flex-1 overflow-hidden border-t border-stroke-divider pt-2 text-caption leading-relaxed whitespace-pre-wrap text-fg-secondary"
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
</template>
