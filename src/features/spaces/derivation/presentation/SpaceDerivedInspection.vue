<script setup lang="ts">
import { TriangleAlert } from "@lucide/vue";
import { computed, shallowRef, toRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import DerivationLineageIcon from "../../../../shared/ui/icons/DerivationLineageIcon.vue";
import { refreshSpaceAsset } from "../../assets/asset-operations";
import { useNodeOperationGate } from "../../canvas/host/use-node-operation-gate";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceManagedAssetPayload } from "../../model/nodes/capabilities";
import { createStructureIndex } from "../../model/structure/structure-index";
import SpaceInspectorSection from "../../session/presentation/SpaceInspectorSection.vue";
import { useSpaceStore } from "../../session/space-store";
import { useDerivationProvenance } from "../use-derivation-provenance";
import SpaceDerivationFailureRecovery from "./SpaceDerivationFailureRecovery.vue";
import SpaceDerivationProvenanceView from "./SpaceDerivationProvenanceView.vue";
import SpaceGroundedDocumentCitations from "./SpaceGroundedDocumentCitations.vue";

const props = defineProps<{ node: SpaceCanvasNode }>();
const { t } = useI18n();
const store = useSpaceStore();
const operations = useNodeOperationGate();
const currentNode = toRef(props, "node");
const { documentProvenance, imageProvenance, videoProvenance, failure } =
  useDerivationProvenance(currentNode);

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
    v-if="imageProvenance"
    :title="$t('spaces.creation.shared.knowledgeDerivation')"
    :icon="DerivationLineageIcon"
    :default-expanded="false"
  >
    <SpaceDerivationProvenanceView :provenance="imageProvenance" />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="videoProvenance"
    :title="$t('spaces.creation.shared.knowledgeDerivation')"
    :icon="DerivationLineageIcon"
    :default-expanded="false"
  >
    <SpaceDerivationProvenanceView :provenance="videoProvenance" />
  </SpaceInspectorSection>

  <SpaceInspectorSection
    v-if="documentProvenance"
    :title="$t('spaces.creation.shared.knowledgeDerivation')"
    :icon="DerivationLineageIcon"
    :default-expanded="documentProvenance.citations.length > 0"
  >
    <SpaceGroundedDocumentCitations :provenance="documentProvenance" />
  </SpaceInspectorSection>
</template>
