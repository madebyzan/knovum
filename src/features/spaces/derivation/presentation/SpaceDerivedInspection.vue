<script setup lang="ts">
import { Sparkles, TriangleAlert } from "@lucide/vue";
import { computed, shallowRef, toRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { refreshSpaceAsset } from "../../assets/asset-operations";
import { useNodeOperationGate } from "../../canvas/workbench/use-node-operation-gate";
import SpaceGroundedDocumentCitations from "../../knowledge/presentation/SpaceGroundedDocumentCitations.vue";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceManagedAssetPayload } from "../../model/nodes/capabilities";
import { createStructureIndex } from "../../model/structure/structure-index";
import SpaceInspectorSection from "../../reading/host/info/presentation/SpaceInspectorSection.vue";
import { useSpaceStore } from "../../session/space-store";
import { useDerivationMetadata } from "../use-derivation-metadata";
import SpaceDerivationFailureRecovery from "./SpaceDerivationFailureRecovery.vue";
import SpaceDerivationMetadataView from "./SpaceDerivationMetadataView.vue";

const props = defineProps<{ node: SpaceCanvasNode }>();
const { t } = useI18n();
const store = useSpaceStore();
const operations = useNodeOperationGate();
const currentNode = toRef(props, "node");
const { documentMetadata, imageMetadata, videoMetadata, failure } = useDerivationMetadata(currentNode);

const retrying = shallowRef(false);
const canRetry = computed(() => {
  if (!props.node) return false;
  return isSpaceManagedAssetPayload(props.node.data) || props.node.data.kind === "markdown";
});

async function onRetry() {
  const spaceId = store.activeSpaceId;
  if (!spaceId || retrying.value || !operations.allows("edit")) return;
  retrying.value = true;
  try {
    if (isSpaceManagedAssetPayload(props.node.data)) {
      const refreshed = await refreshSpaceAsset(spaceId, props.node.id);
      if (refreshed) store.applyNodeContentForSpace(spaceId, props.node.id, refreshed);
    } else if (props.node.data.kind === "markdown") {
      store.applyNodeContentForSpace(spaceId, props.node.id, {
        ...props.node.data,
        derivationState: undefined,
      });
      await store.saveNodeContentForSpace(spaceId, {
        id: props.node.id,
        expectedContent: props.node.data,
        data: { ...props.node.data, derivationState: undefined },
      });
    }
    toast.success(t("common.retry"));
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    retrying.value = false;
  }
}

async function removeFailedOutput() {
  if (!operations.allows("structure")) return;
  const structureNodeId = createStructureIndex(store.editSnapshot.structure).structureNodeIdByNodeId.get(
    props.node.id,
  );
  if (!structureNodeId) throw new Error("Derived output is unavailable in the Space structure");
  await store.executeSpaceEdit({ kind: "structure.delete-subtrees", rootIds: [structureNodeId] });
}
</script>

<template>
  <SpaceInspectorSection
    v-if="failure"
    :title="$t('spaces.creation.shared.failedAttempt')"
    :icon="TriangleAlert"
    :default-expanded="true"
  >
    <SpaceDerivationFailureRecovery
      :failure="failure"
      :can-retry="canRetry && operations.allows('edit')"
      :retrying="retrying"
      @retry="onRetry"
      @remove="removeFailedOutput"
    />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="imageMetadata"
    :title="$t('spaces.creation.shared.knowledgeDerivation')"
    :icon="Sparkles"
    :default-expanded="false"
  >
    <SpaceDerivationMetadataView :metadata="imageMetadata" />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="videoMetadata"
    :title="$t('spaces.creation.shared.knowledgeDerivation')"
    :icon="Sparkles"
    :default-expanded="false"
  >
    <SpaceDerivationMetadataView :metadata="videoMetadata" />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="documentMetadata"
    :title="$t('spaces.creation.shared.knowledgeDerivation')"
    :icon="Sparkles"
    :default-expanded="documentMetadata.citations.length > 0"
  >
    <SpaceGroundedDocumentCitations :metadata="documentMetadata" />
  </SpaceInspectorSection>
</template>
