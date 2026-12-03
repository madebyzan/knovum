<script setup lang="ts">
import { computed, defineAsyncComponent, inject, provide } from "vue";

import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import { pdfDocumentPath } from "../../assets/file-presentation";
import SpaceCitationPreview from "../../conversations/presentation/SpaceCitationPreview.vue";
import type { KnowledgeLocator } from "../../knowledge/model/schema/chunk";
import type { KnowledgeChunk } from "../../knowledge/model/schema/persisted-chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type {
  SpaceAudioPayload,
  SpaceCodePayload,
  SpaceFilePayload,
  SpaceImagePayload,
  SpaceMarkdownPayload,
  SpaceNotePayload,
  SpaceVideoPayload,
  SpaceWebsitePayload,
} from "../../model/nodes/node-payload";
import type { SourceReaderKind } from "../source-reader-target";
import { isSpreadsheetPayload } from "../spreadsheet-sheet-projection";
import type { SurfaceSelectionState } from "./use-reader-selection";
import { useReadingCitations } from "./use-reading-citations";

const SpacePdfReader = defineAsyncComponent(() => import("../../assets/pdf-reader/SpacePdfReader.vue"));
const SpaceCodeReadingSurface = defineAsyncComponent(() => import("./SpaceCodeReadingSurface.vue"));
const SpaceDocumentReadingSurface = defineAsyncComponent(() => import("./SpaceDocumentReadingSurface.vue"));
const SpaceImageReadingSurface = defineAsyncComponent(() => import("./SpaceImageReadingSurface.vue"));
const SpaceMarkdownReadingSurface = defineAsyncComponent(() => import("./SpaceMarkdownReadingSurface.vue"));
const SpaceSlidesReadingSurface = defineAsyncComponent(() => import("./SpaceSlidesReadingSurface.vue"));
const SpaceSpreadsheetReadingSurface = defineAsyncComponent(
  () => import("./SpaceSpreadsheetReadingSurface.vue"),
);
const SpaceTranscriptReadingSurface = defineAsyncComponent(
  () => import("./SpaceTranscriptReadingSurface.vue"),
);
const SpaceWebsiteReadingSurface = defineAsyncComponent(() => import("./SpaceWebsiteReadingSurface.vue"));
const SpaceWordReadingSurface = defineAsyncComponent(() => import("./SpaceWordReadingSurface.vue"));

const props = withDefaults(
  defineProps<{
    node: SpaceCanvasNode;
    kind: SourceReaderKind;
    chunks: readonly KnowledgeChunk[];
    loading: boolean;
    recognizedPdfPages: ReadonlyMap<number, readonly string[]>;
    recognizedText: (resourceId: string) => string | undefined;
    locator?: KnowledgeLocator | undefined;
    locateNonce?: number | undefined;
    quote?: string | undefined;
    visible?: boolean;
  }>(),
  { visible: true },
);

const parentVisible = inject(overlayScopeVisibleKey, undefined);
provide(
  overlayScopeVisibleKey,
  computed(() => (parentVisible?.value ?? true) && props.visible),
);

const emit = defineEmits<{
  pdfPageChange: [page: number];
  surfaceSelection: [state: SurfaceSelectionState | undefined];
}>();

const pdfPath = computed(() => pdfDocumentPath(props.node.data));
const pdfTargetPage = computed(() =>
  props.locator?.location.kind === "pdf" ? props.locator.location.page : undefined,
);
const isSpreadsheet = computed(() => isSpreadsheetPayload(props.node.data));
const fileReadingCitations = useReadingCitations(() =>
  props.node.data.kind === "file" ? props.node : undefined,
);
</script>

<template>
  <SpacePdfReader
    v-if="kind === 'pdf' && pdfPath"
    :node="node"
    :path="pdfPath"
    :page="pdfTargetPage"
    :locate-nonce="locateNonce"
    :passage="quote"
    :recognized-pages="recognizedPdfPages"
    @pointerover="fileReadingCitations.hover.onBodyPointerOver"
    @pointerout="fileReadingCitations.hover.onBodyPointerOut"
    @click.capture="fileReadingCitations.onCitationLinkClick"
    @page-change="emit('pdfPageChange', $event)"
  />
  <SpaceWordReadingSurface
    v-else-if="kind === 'word' && node.data.kind === 'file'"
    :node="node as SpaceCanvasNode<SpaceFilePayload>"
    :quote="quote"
    :locate-nonce="locateNonce"
    @pointerover="fileReadingCitations.hover.onBodyPointerOver"
    @pointerout="fileReadingCitations.hover.onBodyPointerOut"
    @click.capture="fileReadingCitations.onCitationLinkClick"
  />
  <SpaceSlidesReadingSurface
    v-else-if="kind === 'slides' && node.data.kind === 'file'"
    :node="node as SpaceCanvasNode<SpaceFilePayload>"
    :chunks="chunks"
    :loading="loading"
    :recognized-text="recognizedText"
    :locator="locator"
    :locate-nonce="locateNonce"
    :quote="quote"
  />
  <SpaceMarkdownReadingSurface
    v-else-if="
      (kind === 'markdown' || kind === 'note') && (node.data.kind === 'markdown' || node.data.kind === 'note')
    "
    :node="node as SpaceCanvasNode<SpaceMarkdownPayload | SpaceNotePayload>"
    :locator="locator"
    :locate-nonce="locateNonce"
    :quote="quote"
  />
  <SpaceWebsiteReadingSurface
    v-else-if="kind === 'website' && node.data.kind === 'website'"
    :node="node as SpaceCanvasNode<SpaceWebsitePayload>"
    :locator="locator"
    :locate-nonce="locateNonce"
    :quote="quote"
  />
  <SpaceTranscriptReadingSurface
    v-else-if="kind === 'media' && (node.data.kind === 'video' || node.data.kind === 'audio')"
    :key="node.id"
    :node="node as SpaceCanvasNode<SpaceVideoPayload | SpaceAudioPayload>"
    :locator="locator"
    :locate-nonce="locateNonce"
    :quote="quote"
    :visible="visible"
  />
  <SpaceImageReadingSurface
    v-else-if="kind === 'image' && node.data.kind === 'image'"
    :node="node as SpaceCanvasNode<SpaceImagePayload>"
    :chunks="chunks"
    :recognized-text="recognizedText"
    :quote="quote"
  />
  <SpaceCodeReadingSurface
    v-else-if="kind === 'code' && node.data.kind === 'code'"
    :node="node as SpaceCanvasNode<SpaceCodePayload>"
    :chunks="chunks"
    :locator="locator"
    :locate-nonce="locateNonce"
  />
  <SpaceSpreadsheetReadingSurface
    v-else-if="isSpreadsheet"
    :node="node"
    :chunks="chunks"
    :loading="loading"
    :locator="locator"
    :locate-nonce="locateNonce"
    :quote="quote"
    @surface-selection="emit('surfaceSelection', $event)"
  />
  <SpaceDocumentReadingSurface
    v-else
    :node="node"
    :chunks="chunks"
    :loading="loading"
    :locator="locator"
    :locate-nonce="locateNonce"
    :quote="quote"
  />
  <SpaceCitationPreview
    :state="fileReadingCitations.hover.active.value"
    @open="fileReadingCitations.openCitation"
    @preview-enter="fileReadingCitations.hover.onPreviewPointerEnter"
    @preview-leave="fileReadingCitations.hover.onPreviewPointerLeave"
  />
</template>
