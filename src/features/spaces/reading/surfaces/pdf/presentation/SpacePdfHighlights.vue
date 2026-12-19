<script setup lang="ts">
import { Image as ImageIcon, LocateFixed, StickyNote } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../../../shared/ui/UiIconButton.vue";
import type { SpaceNodeAnnotation } from "../../../../canvas/host/annotations/annotation-operations";
import SpaceReadingAnnotation from "../../../../canvas/host/annotations/SpaceReadingAnnotation.vue";
import type { PdfProvenanceLink } from "./use-pdf-source-links";

const props = defineProps<{
  annotations: readonly SpaceNodeAnnotation[];
  activeAnnotationId?: string | undefined;
  links: readonly PdfProvenanceLink[];
  currentPage: number;
}>();

const emit = defineEmits<{
  jumpAnnotation: [annotation: SpaceNodeAnnotation];
  saveBody: [annotationId: string, body: string];
  promoteAnnotation: [annotation: SpaceNodeAnnotation];
  removeAnnotation: [annotationId: string];
  jumpPage: [link: PdfProvenanceLink];
  revealCanvas: [targetNodeId: string];
}>();

const { t } = useI18n();
const hasAny = computed(() => props.annotations.length > 0 || props.links.length > 0);

function annotationPageLabel(annotation: SpaceNodeAnnotation): string {
  return annotation.locator.location.kind === "pdf" ? `p.${annotation.locator.location.page}` : "PDF";
}
</script>

<template>
  <div v-if="hasAny" class="space-y-2 p-2">
    <div v-if="annotations.length" class="space-y-1.5">
      <SpaceReadingAnnotation
        v-for="item in annotations"
        :key="item.id"
        :annotation="item"
        :location-label="annotationPageLabel(item)"
        :active="
          item.id === activeAnnotationId ||
          (item.locator.location.kind === 'pdf' && item.locator.location.page === currentPage)
        "
        @jump="emit('jumpAnnotation', $event)"
        @save-body="(id, body) => emit('saveBody', id, body)"
        @promote="emit('promoteAnnotation', $event)"
        @reveal-promoted="emit('revealCanvas', $event)"
        @remove="emit('removeAnnotation', $event)"
      />
    </div>

    <div v-if="links.length" class="space-y-1.5">
      <p
        v-if="annotations.length"
        class="px-0.5 pt-1 text-[10px] font-medium tracking-wide text-fg-tertiary uppercase"
      >
        {{ t("spaces.inspector.reader.highlights") }}
      </p>
      <div
        v-for="link in links"
        :key="link.id"
        class="group rounded-lg border border-stroke-divider/70 bg-surface-raised p-2 transition-colors hover:border-stroke-strong"
        :class="link.page === currentPage && 'border-surface-accent/50'"
      >
        <div class="flex items-center justify-between gap-1">
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            @click="emit('jumpPage', link)"
          >
            <ImageIcon v-if="link.targetKind === 'image'" class="size-3 shrink-0 text-fg-accent" />
            <StickyNote v-else class="size-3 shrink-0 text-amber-500" />
            <span class="truncate text-caption-sm font-medium text-fg-primary">{{ link.targetTitle }}</span>
          </button>
          <span class="shrink-0 text-[10px] text-fg-tertiary tabular-nums">p.{{ link.page }}</span>
          <UiIconButton
            :label="t('spaces.canvas.revealInCanvas')"
            size="sm"
            tooltip
            @click="emit('revealCanvas', link.targetNodeId)"
          >
            <LocateFixed class="size-3" />
          </UiIconButton>
        </div>
        <button
          v-if="link.quote && link.targetKind !== 'image'"
          type="button"
          class="mt-1 line-clamp-3 w-full border-l-2 border-amber-400/75 pl-2 text-left text-caption-sm leading-relaxed text-fg-secondary"
          @click="emit('jumpPage', link)"
        >
          {{ link.quote }}
        </button>
      </div>
    </div>
  </div>
  <p v-else class="p-6 text-center text-caption-sm text-fg-tertiary">
    {{ t("spaces.inspector.reader.noAnnotations") }}
  </p>
</template>
