<script setup lang="ts">
import { camelCase, compact } from "es-toolkit";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceManagedAssetPayload } from "../../model/nodes/capabilities";
import type { SpaceMarkdownPayload, SpaceNotePayload } from "../../model/nodes/node-payload";
import SpaceInlineTagStrip from "./SpaceInlineTagStrip.vue";

const CJK_CHARS_PER_MINUTE = 350;
const LATIN_WORDS_PER_MINUTE = 220;

const props = defineProps<{
  node: SpaceCanvasNode<SpaceMarkdownPayload | SpaceNotePayload>;
}>();

const { d, t } = useI18n();

function estimateReadingMinutes(text: string): number | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const cjkCount = (
    trimmed.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) ?? []
  ).length;
  const latinWords = trimmed
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
    .split(/\s+/u)
    .filter(Boolean).length;
  const totalMinutes = cjkCount / CJK_CHARS_PER_MINUTE + latinWords / LATIN_WORDS_PER_MINUTE;
  return totalMinutes > 0 ? Math.max(1, Math.round(totalMinutes)) : undefined;
}

const metaSegments = computed(() => {
  const data = props.node.data;
  const rawText = data.kind === "markdown" ? data.text : data.plainText;
  const minutes = estimateReadingMinutes(rawText);
  const modifiedLabel =
    isSpaceManagedAssetPayload(data) && data.modifiedAt !== undefined
      ? d(data.modifiedAt, "short")
      : undefined;
  return compact([
    t(`spaces.nodeTypes.${camelCase(data.kind)}`),
    modifiedLabel,
    minutes !== undefined ? t("spaces.inspector.reader.readingMinutes", { minutes }) : undefined,
  ]);
});
</script>

<template>
  <div data-reader-ignore-selection class="mb-6 space-y-2.5 select-none">
    <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption text-fg-tertiary">
      <template v-for="(segment, index) in metaSegments" :key="segment">
        <span v-if="index > 0" aria-hidden="true" class="text-fg-tertiary/45">·</span>
        <span class="tabular-nums">{{ segment }}</span>
      </template>
    </div>
    <SpaceInlineTagStrip :node="node" />
  </div>
</template>
