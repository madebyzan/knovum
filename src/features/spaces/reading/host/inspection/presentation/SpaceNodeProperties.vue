<script setup lang="ts">
import { camelCase } from "es-toolkit";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../../../../foundation/desktop/CopyButton.vue";
import { formatBytes } from "../../../../../../shared/format/bytes";
import { mediaProviderDisplayName } from "../../../../model/media/provider-display-name";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import {
  isSpaceManagedAssetPayload,
  isSpaceMediaPayload,
  isSpaceWebsitePayload,
} from "../../../../model/nodes/capabilities";
import type { SpaceNodePayload } from "../../../../model/nodes/node-payload";

interface MetadataField {
  label: string;
  value: string | undefined;
  multiline?: boolean;
  copyable?: boolean;
  tabular?: boolean;
}

const props = defineProps<{ node: SpaceCanvasNode }>();
const { d, t } = useI18n();

const fields = computed(() => {
  const data = props.node.data;
  const asset = isSpaceManagedAssetPayload(data) ? data : undefined;
  const media = isSpaceMediaPayload(data) ? data : undefined;
  const source = sourceField(data);
  const allFields: MetadataField[] = [
    { label: t("spaces.inspector.fields.type"), value: t(`spaces.nodeTypes.${camelCase(data.kind)}`) },
    source,
    ...websiteFields(data),
    {
      label: t("spaces.inspector.fields.provider"),
      value: media?.origin ? mediaProviderDisplayName(media.origin.provider) : undefined,
    },
    {
      label: t("spaces.importExport.fileName"),
      value: asset?.fileName === data.title ? undefined : asset?.fileName,
    },
    {
      label: t("spaces.inspector.fields.size"),
      value: optionalByteSize(asset?.sizeBytes),
      tabular: true,
    },
    {
      label: t("spaces.inspector.fields.modified"),
      value: modifiedAtLabel(asset?.modifiedAt),
      tabular: true,
    },
  ];
  return allFields.filter((row): row is MetadataField & { value: string } => Boolean(row.value));
});

function optionalByteSize(value: number | undefined): string | undefined {
  return value === undefined ? undefined : formatBytes(value);
}

function sourceField(data: SpaceNodePayload): MetadataField {
  const originalUrl = isSpaceMediaPayload(data) && Boolean(data.origin);
  return {
    label: t(originalUrl ? "spaces.inspector.fields.originalUrl" : "spaces.inspector.fields.source"),
    value: sourceUrl(data),
    copyable: true,
  };
}

function websiteFields(data: SpaceNodePayload): MetadataField[] {
  if (!isSpaceWebsitePayload(data)) return [];
  return [
    { label: t("spaces.inspector.fields.siteName"), value: data.siteName },
    { label: t("spaces.inspector.fields.description"), value: data.description, multiline: true },
    { label: t("spaces.inspector.fields.canonicalUrl"), value: data.canonicalUrl, copyable: true },
  ];
}

function modifiedAtLabel(value: number | undefined) {
  return value === undefined ? undefined : d(value, "short");
}

function sourceUrl(data: SpaceNodePayload) {
  if (isSpaceWebsitePayload(data)) return data.url;
  return isSpaceMediaPayload(data) ? data.origin?.url : undefined;
}
</script>

<template>
  <dl class="space-y-1.5">
    <div
      v-for="row in fields"
      :key="row.label"
      class="group grid grid-cols-[5.25rem_minmax(0,1fr)] items-baseline gap-x-3"
    >
      <dt class="truncate text-caption text-fg-tertiary">{{ row.label }}</dt>
      <dd class="flex min-w-0 items-center gap-1 text-caption text-fg-secondary">
        <span
          class="min-w-0 flex-1"
          :class="[
            row.multiline ? 'line-clamp-3 leading-relaxed' : 'truncate',
            row.tabular && 'tabular-nums',
          ]"
          :title="row.value"
          >{{ row.value }}</span
        >
        <CopyButton
          v-if="row.copyable"
          :text="row.value"
          class="-my-1 shrink-0 opacity-0 transition-opacity duration-100 group-hover:opacity-100 focus-visible:opacity-100"
        />
      </dd>
    </div>
  </dl>
</template>
