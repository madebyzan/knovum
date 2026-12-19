<script setup lang="ts">
import { Link2, Pencil } from "@lucide/vue";
import { isString } from "es-toolkit";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import { systemKnowledgeObjectKind } from "../../model/knowledge/object-types";
import type { SpaceKnowledgeObjectPayload } from "../../model/nodes/node-payload";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { useSpaceObjectTypesQuery } from "../../session/knowledge/queries/use-space-object-types-query";
import { useSpaceStore } from "../../session/space-store";

const props = withDefaults(
  defineProps<{ data: SpaceKnowledgeObjectPayload; editable?: boolean; editDisabled?: boolean }>(),
  {
    editable: true,
  },
);
const emit = defineEmits<{ edit: [] }>();
const { t } = useI18n();
const store = useSpaceStore();
const typesQuery = useSpaceObjectTypesQuery(() => store.activeSpaceId);
const objectType = computed(() => typesQuery.data.value?.find((type) => type.id === props.data.objectTypeId));
const typeLabel = computed(() => {
  const key = systemKnowledgeObjectKind(props.data.objectTypeId);
  return key
    ? t(`spaces.knowledgeObjectTypes.${key}`)
    : (objectType.value?.name ?? t("spaces.knowledge.objects.custom"));
});
const fields = computed(() =>
  (objectType.value?.fields ?? []).flatMap((field) => {
    const raw = props.data.properties[field.key];
    if (!["string", "number", "boolean"].includes(typeof raw) || raw === props.data.summary) return [];
    let displayValue = String(raw);
    let targetNodeId: string | undefined;
    if (field.kind === "node-ref" && isString(raw)) {
      const targetNode = store.nodes.find((n) => n.id === raw);
      if (targetNode) {
        displayValue = targetNode.data.title;
        targetNodeId = targetNode.id;
      }
    }
    return [{ key: field.key, label: field.label, value: displayValue, targetNodeId }];
  }),
);

function reveal(nodeId: string) {
  revealSpaceNode(nodeId);
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center gap-2">
      <UiBadge size="sm">{{ typeLabel }}</UiBadge>
      <UiBadge size="sm" variant="accent">
        {{ t(`spaces.knowledge.status.labels.${data.status}`) }}
      </UiBadge>
      <UiButton
        v-if="editable"
        size="sm"
        variant="ghost"
        class="ml-auto shrink-0"
        :disabled="editDisabled"
        @click="emit('edit')"
      >
        <Pencil class="size-3" />{{ t("common.edit") }}
      </UiButton>
    </div>

    <section v-if="data.summary">
      <h4 class="text-caption font-medium text-fg-tertiary">
        {{ t("spaces.knowledge.summary") }}
      </h4>
      <p class="mt-1 text-body leading-relaxed whitespace-pre-wrap text-fg-secondary">
        {{ data.summary }}
      </p>
    </section>

    <dl v-if="fields.length" class="space-y-1.5">
      <div
        v-for="field in fields"
        :key="field.key"
        class="grid grid-cols-[5.25rem_minmax(0,1fr)] items-baseline gap-x-3"
      >
        <dt class="truncate text-caption text-fg-tertiary">{{ field.label }}</dt>
        <dd class="min-w-0 text-caption text-fg-secondary">
          <button
            v-if="field.targetNodeId"
            type="button"
            class="inline-flex max-w-full items-center gap-1.5 rounded-md bg-surface-control px-2 py-0.5 text-caption text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            @click="reveal(field.targetNodeId)"
          >
            <Link2 class="size-3 shrink-0 text-fg-tertiary" />
            <span class="truncate">{{ field.value }}</span>
          </button>
          <span v-else class="block leading-relaxed whitespace-pre-wrap">{{ field.value }}</span>
        </dd>
      </div>
    </dl>
  </div>
</template>
