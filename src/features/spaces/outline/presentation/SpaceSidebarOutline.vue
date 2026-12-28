<script setup lang="ts">
import { ShieldAlert, ShieldCheck } from "@lucide/vue";
import { computed, inject, nextTick, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { workspaceSidebarKey } from "../../../../shared/contracts/workspace-sidebar";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { useSpaceKnowledgeHealthQuery } from "../../session/knowledge/queries/use-space-knowledge-health-query";
import { useSpaceStore } from "../../session/space-store";
import SpaceOutline from "./SpaceOutline.vue";

const store = useSpaceStore();
const { t } = useI18n();
const sidebar = inject(workspaceSidebarKey)!;
const healthQuery = useSpaceKnowledgeHealthQuery(() => store.activeSpaceId);
const healthIssues = computed(() => healthQuery.data.value ?? []);
const hasCriticalHealth = computed(() => healthIssues.value.some((issue) => issue.severity === "critical"));

const content = useTemplateRef<HTMLElement>("content");

watch(
  () => store.outlineFocusRequest,
  async () => {
    sidebar.reveal();
    await nextTick();
    content.value?.focus({ preventScroll: true });
  },
);
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <section
      v-if="store.editSnapshot.structure.length"
      class="flex min-h-0 flex-1 flex-col pt-4"
      :aria-label="t('spaces.sidebar.outline.title')"
    >
      <div class="flex shrink-0 items-center justify-between pr-2.5 pb-1 pl-4.5">
        <h2 class="text-caption-sm font-medium text-fg-tertiary">
          {{ t("spaces.sidebar.outline.title") }}
        </h2>
        <UiTooltip
          v-if="healthIssues.length"
          :text="`${t('spaces.knowledge.health.title')} (${healthIssues.length})`"
          side="top"
        >
          <button
            type="button"
            :aria-label="`${t('spaces.knowledge.health.title')} (${healthIssues.length})`"
            :class="[
              'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-1.5 text-caption-sm font-medium tabular-nums transition-colors duration-100 ease-standard',
              hasCriticalHealth
                ? 'bg-surface-danger-subtle text-fg-danger hover:bg-surface-danger-subtle-hover'
                : 'bg-surface-warning-subtle text-fg-warning hover:bg-surface-warning-subtle-hover',
            ]"
            @click="store.openKnowledgeHealth()"
          >
            <ShieldAlert class="size-3 shrink-0" :stroke-width="1.75" />
            <span>{{ healthIssues.length }}</span>
          </button>
        </UiTooltip>
        <UiIconButton
          v-else
          :label="t('spaces.knowledge.health.title')"
          size="sm"
          tooltip
          class="size-5 text-fg-tertiary hover:text-fg-primary"
          @click="store.openKnowledgeHealth()"
        >
          <ShieldCheck class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
      </div>
      <div class="min-h-0 flex-1">
        <div
          ref="content"
          tabindex="-1"
          class="h-full pr-1 pb-3 pl-2.5 outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:ring-inset"
        >
          <SpaceOutline />
        </div>
      </div>
    </section>
  </div>
</template>
