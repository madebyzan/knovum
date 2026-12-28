<script setup lang="ts">
import { computed, onScopeDispose, shallowRef, watch } from "vue";
import {
  Circle as KonvaCircle,
  Group as KonvaGroup,
  Line as KonvaLine,
  Rect as KonvaRect,
  Text as KonvaText,
} from "vue-konva/core";

import { spaceCanvasOverviewSource } from "../../../assets/node-preview-source";
import { extractKnowledgeObjectContent } from "../../../model/knowledge/object-presentation";
import { systemKnowledgeObjectKind } from "../../../model/knowledge/object-types";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceNodePayload } from "../../../model/nodes/node-payload";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import {
  loadCanvasOverviewImage,
  peekCanvasOverviewImage,
  releaseCanvasOverviewImage,
} from "../overview/assets";

export interface CollapsedDeckFolioPreview {
  node: SpaceCanvasNode;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
}

const props = defineProps<{
  card: CollapsedDeckFolioPreview;
  palette: CanvasPalette;
  zoom: number;
}>();

const FOLIO_PREVIEW_MAX_EDGE_PX = 256;
const AUDIO_WAVE_HEIGHTS = [8, 15, 11, 17, 9] as const;
const MONO_FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";

const data = computed(() => props.card.node.data);
const imageUrl = computed(() => spaceCanvasOverviewSource(data.value) || undefined);
const previewBitmap = shallowRef<ImageBitmap | undefined>(undefined);
let requestToken = 0;

function releaseCurrentBitmap() {
  if (!previewBitmap.value) return;
  releaseCanvasOverviewImage(previewBitmap.value);
  previewBitmap.value = undefined;
}

async function hydratePreviewBitmap(url: string, token: number) {
  try {
    const bitmap = await loadCanvasOverviewImage(url, FOLIO_PREVIEW_MAX_EDGE_PX);
    if (token !== requestToken) {
      releaseCanvasOverviewImage(bitmap);
      return;
    }
    previewBitmap.value = bitmap;
  } catch {
    // Unreadable or still-decoding preview falls back cleanly to the card's title/snippet layout.
  }
}

watch(
  imageUrl,
  (url) => {
    const token = ++requestToken;
    releaseCurrentBitmap();
    if (!url) return;
    const cached = peekCanvasOverviewImage(url, FOLIO_PREVIEW_MAX_EDGE_PX);
    if (cached) {
      previewBitmap.value = cached;
      return;
    }
    void hydratePreviewBitmap(url, token);
  },
  { immediate: true },
);

onScopeDispose(() => {
  requestToken += 1;
  releaseCurrentBitmap();
});

const imageFillConfig = computed(() => {
  const img = previewBitmap.value;
  if (!img || img.width === 0 || img.height === 0) return undefined;
  const scale = Math.max(props.card.width / img.width, props.card.height / img.height);
  return {
    fillPatternImage: img as unknown as HTMLImageElement,
    fillPatternRepeat: "no-repeat" as const,
    fillPatternScale: { x: scale, y: scale },
    fillPatternX: (props.card.width - img.width * scale) / 2,
    fillPatternY: (props.card.height - img.height * scale) / 2,
  };
});

function cleanSnippet(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/^#{1,6}\s+/gmu, "")
    .replace(/[*_`[\]>]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 72);
}

const SNIPPET_EXTRACTORS: {
  [K in SpaceNodePayload["kind"]]?: (payload: Extract<SpaceNodePayload, { kind: K }>) => string;
} = {
  object: (payload) => cleanSnippet(extractKnowledgeObjectContent(payload).primaryText),
  markdown: (payload) => cleanSnippet(payload.text),
  note: (payload) => cleanSnippet(payload.plainText),
  text: (payload) => cleanSnippet(payload.plainText),
  code: (payload) => (payload.previewText ?? payload.fileName).trim().slice(0, 72),
  website: (payload) => cleanSnippet(payload.contentPreview || payload.description || payload.url),
  file: (payload) => cleanSnippet(payload.previewText || payload.fileName),
};

const snippet = computed(() => {
  const extract = SNIPPET_EXTRACTORS[data.value.kind] as ((value: SpaceNodePayload) => string) | undefined;
  return extract ? extract(data.value) : "";
});

const objectAccentColor = computed(() => {
  if (data.value.kind !== "object") return props.palette.accent;
  switch (systemKnowledgeObjectKind(data.value.objectTypeId)) {
    case "claim":
      return props.palette.relationByColor.blue;
    case "evidence":
      return props.palette.relationByColor.green;
    case "question":
      return props.palette.relationByColor.amber;
    case "decision":
      return props.palette.relationByColor.purple;
    default:
      return props.palette.accent;
  }
});

const titleConfig = computed(() => {
  const isObject = data.value.kind === "object";
  const isCode = data.value.kind === "code";
  const singleLine = isCode || data.value.kind === "audio";
  return {
    x: isObject ? 16 : 8,
    y: 7,
    width: props.card.width - (isObject ? 23 : 16),
    height: singleLine ? 11 : 20,
    text: data.value.title,
    fill: props.palette.foreground,
    fontFamily: isCode ? MONO_FONT : props.palette.typography.fontFamily,
    fontSize: isCode ? 7.2 : singleLine ? 7.5 : 8,
    fontStyle: "600",
    lineHeight: 1.25,
    ellipsis: true,
    ...(singleLine ? { wrap: "none" } : {}),
  };
});

const snippetConfig = computed(() => {
  const isCode = data.value.kind === "code";
  return {
    x: 8,
    y: isCode ? 20 : 28,
    width: props.card.width - 16,
    height: isCode ? 30 : 22,
    text: snippet.value,
    fill: props.palette.foregroundSecondary,
    fontFamily: isCode ? MONO_FONT : props.palette.typography.fontFamily,
    fontSize: isCode ? 6.2 : 6.5,
    lineHeight: isCode ? 1.35 : 1.3,
    opacity: 0.76,
    ellipsis: true,
  };
});
</script>

<template>
  <KonvaGroup
    :config="{
      x: card.x,
      y: card.y,
      rotation: card.rotation,
      opacity: card.opacity,
      listening: false,
    }"
  >
    <KonvaRect
      :config="{
        width: card.width,
        height: card.height,
        fill: imageFillConfig ? undefined : palette.panel,
        ...imageFillConfig,
        stroke: palette.borderStrong,
        strokeWidth: 1 / zoom,
        cornerRadius: 7,
        shadowColor: 'rgba(15, 23, 42, 0.09)',
        shadowBlur: 8,
        shadowOffsetY: 2,
        shadowForStrokeEnabled: false,
        perfectDrawEnabled: false,
      }"
    />

    <template v-if="imageFillConfig && data.kind === 'video'">
      <KonvaCircle
        :config="{
          x: card.width / 2,
          y: card.height * 0.42,
          radius: 8,
          fill: 'rgba(15, 23, 42, 0.68)',
        }"
      />
      <KonvaLine
        :config="{
          points: [
            card.width / 2 - 2.2,
            card.height * 0.42 - 3.2,
            card.width / 2 + 3.4,
            card.height * 0.42,
            card.width / 2 - 2.2,
            card.height * 0.42 + 3.2,
          ],
          closed: true,
          fill: '#ffffff',
        }"
      />
    </template>

    <template v-else-if="!imageFillConfig">
      <KonvaCircle
        v-if="data.kind === 'object'"
        :config="{ x: 10, y: 11, radius: 2.5, fill: objectAccentColor }"
      />
      <KonvaText :config="titleConfig" />
      <template v-if="data.kind === 'audio'">
        <KonvaRect
          v-for="(barHeight, barIndex) in AUDIO_WAVE_HEIGHTS"
          :key="barIndex"
          :config="{
            x: card.width / 2 - 14 + barIndex * 6.5,
            y: 32 - barHeight / 2,
            width: 2.6,
            height: barHeight,
            fill: palette.foregroundSecondary,
            opacity: 0.42,
            cornerRadius: 1.3,
          }"
        />
      </template>
      <KonvaText v-else-if="snippet" :config="snippetConfig" />
    </template>
  </KonvaGroup>
</template>
