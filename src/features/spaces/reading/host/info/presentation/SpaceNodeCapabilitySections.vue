<script setup lang="ts">
import { ArrowRightLeft, MessageSquareQuote, ScanText } from "@lucide/vue";

import SpaceKnowledgeObjectInspection from "../../../../knowledge/presentation/SpaceKnowledgeObjectInspection.vue";
import SpaceMediaKnowledge from "../../../../media/presentation/SpaceMediaKnowledge.vue";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import SpaceInspectorSection from "../../../../session/presentation/SpaceInspectorSection.vue";
import SpaceDocumentCoverage from "./SpaceDocumentCoverage.vue";
import SpacePortalEditor from "./SpacePortalEditor.vue";

defineProps<{ node: SpaceCanvasNode }>();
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
    <SpaceKnowledgeObjectInspection :node-id="node.id" :data="node.data" />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="node.data.kind === 'audio' || node.data.kind === 'video'"
    :title="$t('spaces.media.analysis.knowledge.title')"
    :icon="ScanText"
    :default-expanded="false"
  >
    <SpaceMediaKnowledge :key="node.id" :node="node" />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="node.data.kind === 'portal'"
    :title="$t('spaces.nodeTypes.portal')"
    :icon="ArrowRightLeft"
  >
    <SpacePortalEditor :node="node" />
  </SpaceInspectorSection>
</template>
