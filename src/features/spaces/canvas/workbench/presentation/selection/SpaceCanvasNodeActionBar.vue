<script setup lang="ts">
import { ToolbarRoot } from "reka-ui";
import { computed, defineAsyncComponent, nextTick, shallowRef, toRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { LocalModelId } from "../../../../../../shared/contracts/generated/ai/LocalModelId";
import type {
  CreationIntentDecisions,
  CreationIntentId,
} from "../../../../derivation/catalog/creation-intent-definitions";
import { hasVisibleCreationActions } from "../../../../derivation/presentation/visible-derivation-actions";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import { useNodeReaderAction } from "../../../../reading/use-node-reader-action";
import {
  nodeSpeechOperationIds,
  type NodeSpeechOperation,
} from "../../../../speech/shared/presentation/node-speech-operations";
import { useNodeSeparation } from "../../../../speech/source-separation/presentation/use-node-separation";
import { isTranslatableNode } from "../../../../translation/translatable-node";
import { useNodeTranslationSessionStore } from "../../../../translation/translation-session-store";
import { CANVAS_ACTION_BAR_CLASSES } from "../../../host/presentation/canvas-action-classes";
import { useNodeActionBarDensity } from "../../../host/presentation/selection/use-node-action-bar-density";
import SpaceCanvasTextFormatBar from "../SpaceCanvasTextFormatBar.vue";
import SpaceCanvasNodeAccessActions from "./SpaceCanvasNodeAccessActions.vue";
import SpaceCanvasNodeTools from "./SpaceCanvasNodeTools.vue";
import SpaceCanvasSelectionMenu from "./SpaceCanvasSelectionMenu.vue";
import type { useCanvasSelectionActions } from "./use-canvas-selection-actions";
import { useNodePrimaryAction } from "./use-node-primary-action";
import { useNodeWebsiteRefresh } from "./use-node-website-refresh";

/** The speech popover and its separation bar only exist once the user opens an operation on a node. */
const SpaceNodeSpeechControls = defineAsyncComponent(
  () => import("../../../../speech/shared/presentation/SpaceNodeSpeechControls.vue"),
);
const SpaceNodeSeparationBar = defineAsyncComponent(
  () => import("../../../../speech/source-separation/presentation/SpaceNodeSeparationBar.vue"),
);
const SpaceNodeTranslationPopover = defineAsyncComponent(
  () => import("../../../../translation/presentation/SpaceNodeTranslationPopover.vue"),
);

const props = defineProps<{
  actions: ReturnType<typeof useCanvasSelectionActions>;
  derivations: CreationIntentDecisions;
  node?: SpaceCanvasNode | undefined;
  availableWidth: number;
  availableHeight?: number | undefined;
}>();
const emit = defineEmits<{ invokeDerivation: [actionId: CreationIntentId] }>();
const { t, locale } = useI18n();
const translationSession = useNodeTranslationSessionStore();
const speechOperation = defineModel<NodeSpeechOperation | undefined>("speechOperation");
const focusOperation = shallowRef<NodeSpeechOperation | "translate">();
watch(speechOperation, (operation, previous) => {
  if (!operation && previous) focusOperation.value = previous;
});
const canTranslate = computed(() => Boolean(props.node && isTranslatableNode(props.node)));
const translationOpen = computed(() => Boolean(props.node && translationSession.nodeId === props.node.id));
watch(translationOpen, (open, previous) => {
  if (!open && previous) focusOperation.value = "translate";
});
const { separation, unavailableReason, startSeparation } = useNodeSeparation(toRef(props, "node"));
function beginSeparation(model?: LocalModelId) {
  translationSession.close();
  speechOperation.value = "separate";
  if (!separation.activeRunId.value) void startSeparation(model);
}
function beginSpeech(operation: NodeSpeechOperation) {
  translationSession.close();
  speechOperation.value = operation;
}
function openTranslation() {
  if (!props.node) return;
  speechOperation.value = undefined;
  translationSession.open(props.node.id);
}
const speechOperations = computed(() => (props.node ? nodeSpeechOperationIds(props.node) : []));
const refreshAction = useNodeWebsiteRefresh(toRef(props, "node"));
const hasCreationActions = computed(() => hasVisibleCreationActions(props.derivations));
const bar = useTemplateRef<HTMLElement>("bar");
const densityIdentity = computed(
  () =>
    `${locale.value}:${props.node?.id}:${props.node?.data.kind}:${props.node?.data.kind === "credential" ? props.node.data.credentialKind : ""}:${speechOperations.value.join(",")}:${props.actions.state.value.canAsk}:${hasCreationActions.value}:${props.actions.state.value.canOpen}:${canTranslate.value}:${Boolean(props.actions.selectedVideoNode.value)}:${Boolean(props.actions.state.value.section)}:${Boolean(refreshAction.value)}`,
);
const { compact, minimal, ready } = useNodeActionBarDensity(
  bar,
  toRef(props, "availableWidth"),
  densityIdentity,
);
const { primary } = useNodePrimaryAction(toRef(props, "node"), props.actions);
const readerAction = useNodeReaderAction(toRef(props, "node"));
watch(
  [ready, focusOperation],
  async ([isReady, operation]) => {
    if (!isReady || !operation) return;
    await nextTick();
    const trigger =
      bar.value?.querySelector<HTMLButtonElement>(`button[data-operation="${operation}"]`) ??
      bar.value?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
    trigger?.focus({ preventScroll: true });
    focusOperation.value = undefined;
  },
  { flush: "post" },
);
const isMedia = computed(() => props.node?.data.kind === "audio" || props.node?.data.kind === "video");
const textKind = computed(() => {
  const kind = props.node?.data.kind;
  return kind === "note" || kind === "text" ? kind : undefined;
});
</script>

<template>
  <SpaceNodeSpeechControls
    v-if="speechOperation"
    v-model:operation="speechOperation"
    :node="node"
    :available-width="availableWidth"
    :available-height="availableHeight"
  >
    <template #separation="{ close }">
      <SpaceNodeSeparationBar :separation="separation" @retry="startSeparation" @close="close" />
    </template>
  </SpaceNodeSpeechControls>
  <SpaceNodeTranslationPopover
    v-else-if="translationOpen && node"
    :node="node"
    :available-width="availableWidth"
    :available-height="availableHeight"
    @close="translationSession.close()"
  />
  <div v-else ref="bar" :class="ready ? 'visible' : 'invisible'" :style="{ maxWidth: `${availableWidth}px` }">
    <ToolbarRoot
      :class="CANVAS_ACTION_BAR_CLASSES"
      :loop="false"
      :aria-label="t('spaces.canvas.nodeActions.label')"
    >
      <SpaceCanvasNodeTools
        :minimal="minimal"
        :actions="actions"
        :derivations="derivations"
        :node="node"
        :compact="compact"
        :can-translate="canTranslate"
        :refresh-action="refreshAction"
        :separating="Boolean(separation.activeRunId.value)"
        :separation-busy="separation.isBusy.value"
        :separation-unavailable-reason="unavailableReason"
        @separate="beginSeparation"
        @begin-speech="beginSpeech"
        @translate="openTranslation"
        @invoke-derivation="emit('invokeDerivation', $event)"
      >
        <SpaceCanvasTextFormatBar
          v-if="textKind"
          :kind="textKind"
          :compact="compact"
          v-bind="actions.selectedAppearance.value ? { appearance: actions.selectedAppearance.value } : {}"
          @update="actions.setAppearance"
        />
      </SpaceCanvasNodeTools>
      <SpaceCanvasSelectionMenu
        :actions="actions"
        :node-tools-visible="
          Boolean(speechOperations.length) ||
          isMedia ||
          (minimal &&
            (actions.state.value.canAsk ||
              hasCreationActions ||
              node?.data.kind === 'credential' ||
              Boolean(primary) ||
              canTranslate ||
              Boolean(refreshAction) ||
              Boolean(actions.selectedVideoNode.value)))
        "
      >
        <template #node-tools>
          <SpaceCanvasNodeTools
            :actions="actions"
            :derivations="derivations"
            :node="node"
            menu-item
            :include-primary="minimal"
            :can-translate="canTranslate"
            :refresh-action="refreshAction"
            :separating="Boolean(separation.activeRunId.value)"
            :separation-busy="separation.isBusy.value"
            :separation-unavailable-reason="unavailableReason"
            @separate="beginSeparation"
            @begin-speech="beginSpeech"
            @translate="openTranslation"
            @invoke-derivation="emit('invokeDerivation', $event)"
          />
        </template>
      </SpaceCanvasSelectionMenu>
      <SpaceCanvasNodeAccessActions
        :export-target="actions.exportTarget.value"
        :reader-action="readerAction"
        @inspect="actions.inspect"
        @save="actions.exportFormat"
      />
    </ToolbarRoot>
  </div>
</template>
