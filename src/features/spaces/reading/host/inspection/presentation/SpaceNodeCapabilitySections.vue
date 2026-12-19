<script setup lang="ts">
import { ArrowRightLeft, MessageSquareQuote, ScanText } from "@lucide/vue";
import { inject } from "vue";

import { SPACE_CAPABILITY_COMPONENTS_KEY } from "../../../../canvas/host/presentation/space-capability-components";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import SpaceInspectorSection from "../../../../session/presentation/SpaceInspectorSection.vue";
import SpaceDocumentCoverage from "./SpaceDocumentCoverage.vue";
import SpacePortalEditor from "./SpacePortalEditor.vue";

defineProps<{ node: SpaceCanvasNode }>();
const capabilities = inject(SPACE_CAPABILITY_COMPONENTS_KEY, {});
</script>

<template>
  <SpaceInspectorSection
    v-if="node.data.kind === 'file' && node.data.documentCoverage?.resources.length"
    :title="$t('spaces.processing.document.resources.title')"
    :count="node.data.documentCoverage.resources.length"
    :icon="ScanText"
    :default-expanded="false"
  >
    <SpaceDocumentCoverage :node="node" />
  </SpaceInspectorSection>
  <SpaceInspectorSection
    v-if="node.data.kind === 'object'"
    :title="$t('spaces.nodeTypes.object')"
    :icon="MessageSquareQuote"
  >
    <component
      :is="capabilities.KnowledgeObjectInspection"
      v-if="capabilities.KnowledgeObjectInspection"
      :node-id="node.id"
      :data="node.data"
    />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="node.data.kind === 'audio' || node.data.kind === 'video'"
    :title="$t('spaces.media.analysis.knowledge.title')"
    :icon="ScanText"
    :default-expanded="false"
  >
    <component
      :is="capabilities.MediaKnowledge"
      v-if="capabilities.MediaKnowledge"
      :key="node.id"
      :node="node"
    />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="node.data.kind === 'portal'"
    :title="$t('spaces.nodeTypes.portal')"
    :icon="ArrowRightLeft"
  >
    <SpacePortalEditor :node="node" />
  </SpaceInspectorSection>
</template>
