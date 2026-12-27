<script setup lang="ts">
import { Link2, Pencil } from "@lucide/vue";
import { isString } from "es-toolkit";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import { knowledgeObjectIcon } from "../../canvas/host/presentation/node-icon";
import {
  extractKnowledgeObjectContent,
  knowledgeObjectAccent,
  knowledgeObjectStatusDotClass,
  knowledgeObjectTypeLabel,
  localizedKnowledgeFieldLabel,
} from "../../model/knowledge/object-presentation";
import type { SpaceKnowledgeObjectPayload } from "../../model/nodes/node-payload";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { useSpaceObjectTypesQuery } from "../../session/knowledge/queries/use-space-object-types-query";
import { useSpaceStore } from "../../session/space-store";

const props = withDefaults(
  defineProps<{
    data: SpaceKnowledgeObjectPayload;
    title?: string;
    editable?: boolean;
    editDisabled?: boolean;
  }>(),
  {
    editable: true,
  },
);
const emit = defineEmits<{ edit: [] }>();
const { t } = useI18n();
const store = useSpaceStore();
const typesQuery = useSpaceObjectTypesQuery(() => store.activeSpaceId);
const objectType = computed(() => typesQuery.data.value?.find((type) => type.id === props.data.objectTypeId));
const accent = computed(() => knowledgeObjectAccent(props.data.objectTypeId));
const icon = computed(() => knowledgeObjectIcon(props.data.objectTypeId));
const typeLabel = computed(() =>
  knowledgeObjectTypeLabel(props.data.objectTypeId, t, objectType.value?.name),
);
const statusDotClass = computed(() => knowledgeObjectStatusDotClass(props.data.status));
const content = computed(() => extractKnowledgeObjectContent(props.data));

const primaryLabel = computed(() => {
  const key = content.value.primaryFieldKey;
  if (!key) return t("spaces.knowledge.summary");
  const schemaField = objectType.value?.fields.find((field) => field.key === key);
  return localizedKnowledgeFieldLabel(schemaField ?? { key, label: key }, props.data.objectTypeId, t);
});

interface SecondaryFieldRow {
  key: string;
  label: string;
  value: string;
  targetNodeId?: string;
}

function buildSchemaFieldRow(
  field: { key: string; label: string; kind: string },
  primaryText: string,
  secondarySummary: string | undefined,
): SecondaryFieldRow | undefined {
  const raw = props.data.properties[field.key];
  if (!["string", "number", "boolean"].includes(typeof raw)) return undefined;
  const textValue = String(raw).trim();
  if (!textValue || textValue === primaryText || textValue === secondarySummary) return undefined;
  const targetNode =
    field.kind === "node-ref" && isString(raw) ? store.nodes.find((n) => n.id === raw) : undefined;
  return {
    key: field.key,
    label: localizedKnowledgeFieldLabel(field, props.data.objectTypeId, t),
    value: targetNode ? targetNode.data.title : textValue,
    ...(targetNode ? { targetNodeId: targetNode.id } : {}),
  };
}

const secondaryFields = computed(() => {
  const { primaryFieldKey, primaryText, secondarySummary, extraProperties } = content.value;
  const handled = new Set<string>();
  const rows: SecondaryFieldRow[] = [];

  for (const field of objectType.value?.fields ?? []) {
    if (field.key === primaryFieldKey) continue;
    const row = buildSchemaFieldRow(field, primaryText, secondarySummary);
    if (!row) continue;
    handled.add(field.key);
    rows.push(row);
  }

  for (const extra of extraProperties) {
    if (handled.has(extra.key)) continue;
    rows.push({
      key: extra.key,
      label: localizedKnowledgeFieldLabel({ key: extra.key, label: extra.key }, props.data.objectTypeId, t),
      value: extra.value,
    });
  }

  return rows;
});

function reveal(nodeId: string) {
  revealSpaceNode(nodeId);
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center gap-2.5">
      <span class="inline-flex items-center gap-1.5 text-caption font-medium text-fg-secondary select-none">
        <component
          :is="icon"
          class="size-3.5 shrink-0"
          :class="accent.iconClass"
          :stroke-width="1.75"
          aria-hidden="true"
        />
        <span>{{ typeLabel }}</span>
      </span>
      <span aria-hidden="true" class="text-caption text-fg-tertiary/45">·</span>
      <span class="inline-flex items-center gap-1.5 text-caption text-fg-tertiary select-none">
        <span class="size-1.5 shrink-0 rounded-full" :class="statusDotClass" aria-hidden="true" />
        <span>{{ t(`spaces.knowledge.status.labels.${data.status}`) }}</span>
      </span>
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

    <h1
      v-if="title?.trim()"
      class="text-title leading-snug font-semibold tracking-title wrap-break-word text-fg-primary"
    >
      {{ title.trim() }}
    </h1>

    <section
      v-if="content.primaryText"
      class="rounded-lg border border-l-2 border-stroke-default bg-surface-muted px-4 py-3.5"
      :class="accent.borderAccentClass"
    >
      <h4 class="text-caption-sm font-medium text-fg-tertiary">
        {{ primaryLabel }}
      </h4>
      <p class="mt-1.5 text-body-lg leading-relaxed whitespace-pre-wrap text-fg-primary">
        {{ content.primaryText }}
      </p>
    </section>

    <section v-if="content.secondarySummary">
      <h4 class="text-caption-sm font-medium text-fg-tertiary">
        {{ t("spaces.knowledge.summary") }}
      </h4>
      <p class="mt-1 text-caption leading-relaxed whitespace-pre-wrap text-fg-secondary">
        {{ content.secondarySummary }}
      </p>
    </section>

    <dl
      v-if="secondaryFields.length"
      class="divide-y divide-stroke-divider rounded-lg border border-stroke-divider"
    >
      <div
        v-for="field in secondaryFields"
        :key="field.key"
        class="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-3 px-3 py-2"
      >
        <dt class="truncate text-caption text-fg-tertiary">{{ field.label }}</dt>
        <dd class="min-w-0 text-caption text-fg-primary">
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
