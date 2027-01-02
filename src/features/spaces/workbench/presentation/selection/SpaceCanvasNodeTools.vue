<script setup lang="ts">
import { ArrowUpRight, RefreshCw } from "@lucide/vue";
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { LocalModelId } from "../../../../../shared/contracts/generated/ai/LocalModelId";
import { toast } from "../../../../../shared/ui/toast";
import type {
  CreationIntentDecisions,
  CreationIntentId,
} from "../../../actions/catalog/creation-intent-definitions";
import SpaceCanvasActionTrigger from "../../../canvas/host/presentation/SpaceCanvasActionTrigger.vue";
import SpaceCanvasSelectionAiActions from "../../../derivation/presentation/canvas/SpaceCanvasSelectionAiActions.vue";
import { addVideoSubtitles } from "../../../derivation/subtitled-video";
import SpaceNodeTranscriptionAction from "../../../media/presentation/SpaceNodeTranscriptionAction.vue";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceCredentialPayload } from "../../../model/nodes/node-payload";
import { openExternalWebsiteUrl } from "../../../session/canvas/selection-actions";
import {
  nodeSpeechOperationIds,
  type NodeSpeechOperation,
} from "../../../speech/studio/presentation/node-speech-operations";
import SpaceNodeSpeechActions from "../../../speech/studio/presentation/SpaceNodeSpeechActions.vue";
import SpaceNodeTranslationMenu from "../../../translation/presentation/SpaceNodeTranslationMenu.vue";
import SpaceCanvasVideoActions from "../SpaceCanvasVideoActions.vue";
import SpaceCanvasCredentialActions from "./SpaceCanvasCredentialActions.vue";
import type { useCanvasSelectionActions } from "./use-canvas-selection-actions";
import { useNodePrimaryAction } from "./use-node-primary-action";
import type { NodeWebsiteRefreshAction } from "./use-node-website-refresh";

/**
 * Node-specific tools split by frequency: primary actions (Ask/Create, Preview/Open, Format,
 * Subtitles, Credential Copy) sit on the toolbar and overflow when minimal; lower-frequency
 * media and speech operations (transcribe, dubbing, audiobook, voice clone, separation) live in the
 * overflow menu.
 */
const props = defineProps<{
  actions: ReturnType<typeof useCanvasSelectionActions>;
  derivations: CreationIntentDecisions;
  node: SpaceCanvasNode | undefined;
  compact?: boolean;
  minimal?: boolean;
  menuItem?: boolean;
  includePrimary?: boolean;
  canTranslate?: boolean;
  refreshAction?: NodeWebsiteRefreshAction | undefined;
  separating: boolean;
  separationBusy: boolean;
  separationUnavailableReason: string | undefined;
}>();
const emit = defineEmits<{
  invokeDerivation: [actionId: CreationIntentId];
  beginSpeech: [operation: NodeSpeechOperation];
  separate: [model?: LocalModelId];
}>();
const { t } = useI18n();
const { primary } = useNodePrimaryAction(toRef(props, "node"), props.actions);
const speechOperations = computed(() => (props.node ? nodeSpeechOperationIds(props.node) : []));
const isMedia = computed(() => props.node?.data.kind === "audio" || props.node?.data.kind === "video");
const websiteUrl = computed(() => (props.node?.data.kind === "website" ? props.node.data.url : undefined));
const isText = computed(() => props.node?.data.kind === "note" || props.node?.data.kind === "text");
const credentialNode = computed(() =>
  props.node?.data.kind === "credential"
    ? (props.node as SpaceCanvasNode<SpaceCredentialPayload>)
    : undefined,
);
const showPrimary = computed(() => (props.menuItem ? Boolean(props.includePrimary) : !props.minimal));
const hasNodeTools = computed(
  () =>
    Boolean(primary.value) ||
    Boolean(props.canTranslate) ||
    Boolean(props.refreshAction) ||
    Boolean(credentialNode.value) ||
    isText.value ||
    Boolean(props.actions.selectedVideoNode.value),
);

function handleOpenExternalWebsite(url: string) {
  void openExternalWebsiteUrl(url).catch((caught) => toast.error(getErrorMessage(caught)));
}
</script>

<template>
  <template v-if="showPrimary">
    <SpaceCanvasSelectionAiActions
      :can-ask="actions.state.value.canAsk"
      :derivations="derivations"
      :compact="compact"
      :menu-item="menuItem"
      :separator="hasNodeTools"
      @ask="actions.ask"
      @invoke-derivation="emit('invokeDerivation', $event)"
    />
    <SpaceCanvasCredentialActions
      v-if="credentialNode"
      :node="credentialNode"
      :compact="compact"
      :menu-item="menuItem"
    />
    <SpaceCanvasActionTrigger
      v-if="primary"
      :label="primary.label"
      :icon="primary.icon"
      :compact="compact"
      :menu-item="menuItem"
      @invoke="primary.run"
    />
    <SpaceNodeTranslationMenu
      v-if="canTranslate && node"
      :node="node"
      :compact="compact"
      :submenu="menuItem"
    />
    <SpaceCanvasActionTrigger
      v-if="refreshAction"
      :label="t(refreshAction.labelKey)"
      :icon="RefreshCw"
      :busy="refreshAction.busy"
      :disabled="refreshAction.busy"
      :compact="compact"
      :menu-item="menuItem"
      @invoke="void refreshAction.run()"
    />
    <slot />
    <SpaceCanvasVideoActions
      v-if="actions.selectedVideoNode.value"
      :compact="compact"
      :menu-item="menuItem"
      :can-add-subtitles="derivations['add-video-subtitles'].state === 'ready'"
      @add-subtitles="
        (model) =>
          model && node
            ? void addVideoSubtitles(node, model)
            : emit('invokeDerivation', 'add-video-subtitles')
      "
    />
  </template>
  <SpaceCanvasActionTrigger
    v-if="menuItem && websiteUrl"
    :label="t('spaces.browser.openExternal')"
    :icon="ArrowUpRight"
    menu-item
    @invoke="handleOpenExternalWebsite(websiteUrl)"
  />
  <SpaceNodeTranscriptionAction v-if="menuItem && node && isMedia" :node="node" menu-item />
  <SpaceNodeSpeechActions
    v-if="menuItem && node && speechOperations.length"
    :node="node"
    menu-item
    :separating="separating"
    :separation-busy="separationBusy"
    :separation-unavailable-reason="separationUnavailableReason"
    @separate="emit('separate', $event)"
    @begin="emit('beginSpeech', $event)"
  />
</template>
