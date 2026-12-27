<script setup lang="ts">
import { Layers } from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import { useNodeDraft } from "../../canvas/host/use-node-draft";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceKnowledgeObjectPayload } from "../../model/nodes/node-payload";
import { useSpaceStore } from "../../session/space-store";
import SpaceKnowledgeObjectEditor from "./SpaceKnowledgeObjectEditor.vue";
import SpaceKnowledgeObjectOverview from "./SpaceKnowledgeObjectOverview.vue";
import SpaceProvenanceSources from "./SpaceProvenanceSources.vue";
import SpaceRelations from "./SpaceRelations.vue";
import SpaceSourceUpdates from "./SpaceSourceUpdates.vue";

const props = defineProps<{ node: SpaceCanvasNode }>();
const { t } = useI18n();
const store = useSpaceStore();
const editing = shallowRef(false);
const draft = useNodeDraft(computed(() => props.node.id));
const objectData = computed(() =>
  props.node.data.kind === "object" ? (props.node.data as SpaceKnowledgeObjectPayload) : undefined,
);
const relationCount = computed(
  () =>
    store.relations.filter(
      (relation) => relation.sourceId === props.node.id || relation.targetId === props.node.id,
    ).length,
);

watch(
  () => props.node.id,
  () => {
    editing.value = false;
  },
);

function beginEdit() {
  if (draft.begin()) editing.value = true;
}

function finishEdit() {
  editing.value = false;
  draft.end();
}
</script>

<template>
  <div
    v-if="objectData"
    class="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-surface-panel"
  >
    <div class="min-h-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain">
      <article class="mx-auto max-w-2xl space-y-6 px-7 pt-6 pb-14">
        <SpaceSourceUpdates
          :key="node.id"
          :node-id="node.id"
          class="-mx-4 border-b border-stroke-divider pb-3"
        />

        <SpaceKnowledgeObjectOverview
          v-if="!editing"
          :data="objectData"
          :title="objectData.title"
          :edit-disabled="!draft.available.value"
          @edit="beginEdit"
        />
        <SpaceKnowledgeObjectEditor
          v-else
          :node-id="node.id"
          :data="objectData"
          @cancel="finishEdit"
          @saved="finishEdit"
        />

        <SpaceProvenanceSources
          v-if="!editing"
          class="border-t border-stroke-divider pt-5"
          target-kind="node"
          :target-id="node.id"
          removable
        />

        <section v-if="!editing && relationCount > 0" class="border-t border-stroke-divider pt-5">
          <header class="mb-2.5 flex items-center gap-1.5">
            <Layers class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" aria-hidden="true" />
            <h4 class="text-caption font-medium text-fg-tertiary">
              {{ t("spaces.knowledge.relations.title") }}
            </h4>
            <span class="text-caption-sm text-fg-tertiary tabular-nums">{{ relationCount }}</span>
          </header>
          <SpaceRelations :node="node" />
        </section>
      </article>
    </div>
    <UiScrollEdgeFade surface="panel" top-class="h-5" bottom-class="h-10" />
  </div>
</template>
