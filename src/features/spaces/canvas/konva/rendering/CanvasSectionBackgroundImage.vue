<script setup lang="ts">
import { useImage } from "@vueuse/core";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { Rect as KonvaRect } from "vue-konva/core";

import { versionedMediaSource } from "../../../../../foundation/media/media-element-source";
import { SECTION_HEADER_HEIGHT } from "../../../model/structure/section-metrics";
import type { ProjectedSection } from "../../core/document/structure-scene";

const props = defineProps<{
  section: ProjectedSection;
  dragOffset?: { x: number; y: number } | undefined;
  path: string;
}>();
const emit = defineEmits<{ error: [error: Error] }>();
const { t } = useI18n();
const { state: image } = useImage(() => ({ src: versionedMediaSource(props.path)! }), {
  onError: () => emit("error", new Error(t("spaces.canvas.sections.backgroundFailed"))),
});
function buildPatternFill(
  source: HTMLImageElement,
  style: "cover" | "ratio" | "repeat",
  width: number,
  height: number,
) {
  const scale = patternScale(style, width / source.naturalWidth, height / source.naturalHeight);
  const repeating = style === "repeat";
  return {
    fillPatternImage: source,
    fillPatternScale: { x: scale, y: scale },
    fillPatternX: repeating ? 0 : (width - source.naturalWidth * scale) / 2,
    fillPatternY: repeating ? 0 : (height - source.naturalHeight * scale) / 2,
    fillPatternRepeat: repeating ? "repeat" : "no-repeat",
  };
}

const config = computed(() => {
  const source = image.value;
  if (!source) return undefined;
  const { width, height } = props.section.layout.size;
  const style = props.section.layout.appearance?.backgroundStyle ?? "cover";
  const collapsed = props.section.layout.collapsed && !props.section.temporarilyExpanded;
  return {
    x: props.section.bounds.left + (props.dragOffset?.x ?? 0),
    y: props.section.bounds.top + (props.dragOffset?.y ?? 0),
    width,
    height: collapsed ? SECTION_HEADER_HEIGHT : height,
    ...buildPatternFill(source, style, width, height),
    opacity: 0.26,
    cornerRadius: 12,
    listening: false,
    perfectDrawEnabled: false,
  };
});
function patternScale(style: "cover" | "ratio" | "repeat", horizontal: number, vertical: number) {
  if (style === "repeat") return 1;
  return style === "ratio" ? Math.min(horizontal, vertical) : Math.max(horizontal, vertical);
}
</script>

<template>
  <KonvaRect v-if="config" :config="config" />
</template>
