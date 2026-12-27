<script setup lang="ts">
import { useImage } from "@vueuse/core";
import { computed } from "vue";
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

export interface CollapsedDeckPreviewCard {
  node: SpaceCanvasNode;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
}

const props = defineProps<{
  card: CollapsedDeckPreviewCard;
  palette: CanvasPalette;
  zoom: number;
}>();

const AUDIO_WAVE_HEIGHTS = [8, 15, 11, 17, 9] as const;

const data = computed(() => props.card.node.data);
const imageUrl = computed(() => spaceCanvasOverviewSource(data.value) || "");
const { state: previewImage } = useImage(() => ({ src: imageUrl.value }));

const imageFillConfig = computed(() => {
  const img = previewImage.value;
  if (!imageUrl.value || !img || img.naturalWidth === 0 || img.naturalHeight === 0) return undefined;
  const scale = Math.max(props.card.width / img.naturalWidth, props.card.height / img.naturalHeight);
  return {
    fillPatternImage: img,
    fillPatternRepeat: "no-repeat" as const,
    fillPatternScale: { x: scale, y: scale },
    fillPatternX: (props.card.width - img.naturalWidth * scale) / 2,
    fillPatternY: (props.card.height - img.naturalHeight * scale) / 2,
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

function previewSnippet(payload: SpaceNodePayload): string {
  const extract = SNIPPET_EXTRACTORS[payload.kind] as ((value: SpaceNodePayload) => string) | undefined;
  return extract ? extract(payload) : "";
}

const snippet = computed(() => previewSnippet(data.value));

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
        perfectDrawEnabled: false,
      }"
    />

    <!-- Real video thumbnail cue when a video cover image is loaded. -->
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

    <!-- Non-image real member previews: Knowledge Objects, Code, Audio, Documents. -->
    <template v-else-if="!imageFillConfig">
      <template v-if="data.kind === 'object'">
        <KonvaCircle :config="{ x: 10, y: 11, radius: 2.5, fill: objectAccentColor }" />
        <KonvaText
          :config="{
            x: 16,
            y: 7,
            width: card.width - 23,
            height: 20,
            text: data.title,
            fill: palette.foreground,
            fontFamily: palette.typography.fontFamily,
            fontSize: 8,
            fontStyle: '600',
            lineHeight: 1.25,
            ellipsis: true,
          }"
        />
        <KonvaText
          v-if="snippet"
          :config="{
            x: 8,
            y: 28,
            width: card.width - 16,
            height: 22,
            text: snippet,
            fill: palette.foregroundSecondary,
            fontFamily: palette.typography.fontFamily,
            fontSize: 6.5,
            lineHeight: 1.3,
            opacity: 0.78,
            ellipsis: true,
          }"
        />
      </template>

      <template v-else-if="data.kind === 'code'">
        <KonvaText
          :config="{
            x: 8,
            y: 7,
            width: card.width - 16,
            height: 11,
            text: data.title,
            fill: palette.foreground,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 7.2,
            fontStyle: '600',
            ellipsis: true,
            wrap: 'none',
          }"
        />
        <KonvaText
          v-if="snippet"
          :config="{
            x: 8,
            y: 20,
            width: card.width - 16,
            height: 30,
            text: snippet,
            fill: palette.foregroundSecondary,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 6.2,
            lineHeight: 1.35,
            opacity: 0.75,
            ellipsis: true,
          }"
        />
      </template>

      <template v-else-if="data.kind === 'audio'">
        <KonvaText
          :config="{
            x: 8,
            y: 7,
            width: card.width - 16,
            height: 11,
            text: data.title,
            fill: palette.foreground,
            fontFamily: palette.typography.fontFamily,
            fontSize: 7.5,
            fontStyle: '600',
            ellipsis: true,
            wrap: 'none',
          }"
        />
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

      <template v-else>
        <KonvaText
          :config="{
            x: 8,
            y: 7,
            width: card.width - 16,
            height: 20,
            text: data.title,
            fill: palette.foreground,
            fontFamily: palette.typography.fontFamily,
            fontSize: 8,
            fontStyle: '600',
            lineHeight: 1.25,
            ellipsis: true,
          }"
        />
        <KonvaText
          v-if="snippet"
          :config="{
            x: 8,
            y: 28,
            width: card.width - 16,
            height: 22,
            text: snippet,
            fill: palette.foregroundSecondary,
            fontFamily: palette.typography.fontFamily,
            fontSize: 6.5,
            lineHeight: 1.3,
            opacity: 0.75,
            ellipsis: true,
          }"
        />
      </template>
    </template>
  </KonvaGroup>
</template>
