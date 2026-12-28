<script setup lang="ts">
import { ChevronsDownUp, ChevronsUpDown, Focus, Shrink } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiSeparator from "../../../../../shared/ui/UiSeparator.vue";
import type {
  CreationIntentDecisions,
  CreationIntentId,
} from "../../../actions/catalog/creation-intent-definitions";
import SpaceCanvasActionTrigger from "../../../canvas/host/presentation/SpaceCanvasActionTrigger.vue";
import SpaceCanvasSelectionAiActions from "../../../derivation/presentation/canvas/SpaceCanvasSelectionAiActions.vue";
import { hasVisibleCreationActions } from "../../../derivation/presentation/visible-derivation-actions";
import SpaceCanvasActionToolbar from "./SpaceCanvasActionToolbar.vue";
import SpaceCanvasNodeAccessActions from "./SpaceCanvasNodeAccessActions.vue";
import SpaceCanvasSectionLayoutControls from "./SpaceCanvasSectionLayoutControls.vue";
import SpaceCanvasSelectionMenu from "./SpaceCanvasSelectionMenu.vue";
import type { useCanvasSelectionActions } from "./use-canvas-selection-actions";

const props = defineProps<{
  actions: ReturnType<typeof useCanvasSelectionActions>;
  derivations: CreationIntentDecisions;
  availableWidth: number;
}>();
const emit = defineEmits<{ invokeDerivation: [actionId: CreationIntentId] }>();
const { t } = useI18n();
const state = computed(() => props.actions.state.value);
const section = computed(() => state.value.section);
const hasCreationActions = computed(() => hasVisibleCreationActions(props.derivations));
const identity = computed(
  () =>
    `${section.value?.id}:${section.value?.collapsed}:${section.value?.autoLayout}:${state.value.content.length}:${state.value.canAsk}:${hasCreationActions.value}`,
);
</script>

<template>
  <SpaceCanvasActionToolbar
    v-slot="{ compact, minimal }"
    :label="t('spaces.canvas.selection.label')"
    :available-width="availableWidth"
    :identity="identity"
  >
    <SpaceCanvasSelectionAiActions
      v-if="!minimal"
      :can-ask="state.canAsk"
      :derivations="derivations"
      :compact="compact"
      separator
      @ask="actions.ask"
      @invoke-derivation="emit('invokeDerivation', $event)"
    />
    <template v-if="section && !section.collapsed">
      <SpaceCanvasSectionLayoutControls
        :section="section"
        :disabled="!state.canEditSection"
        :compact="compact"
        @layout="actions.updateSectionLayout"
        @fill="actions.setSectionFill"
        @resize="actions.resizeSection"
      />
      <UiSeparator orientation="vertical" class="mx-0.5 h-4" />
    </template>
    <template v-if="!minimal">
      <SpaceCanvasActionTrigger
        :label="t('spaces.canvas.sections.fitToContents')"
        :icon="Shrink"
        :compact="compact"
        :disabled="!state.canFitSection"
        @invoke="actions.fitSection"
      />
      <SpaceCanvasActionTrigger
        :label="t(section?.collapsed ? 'spaces.canvas.sections.expand' : 'spaces.canvas.sections.collapse')"
        :icon="section?.collapsed ? ChevronsUpDown : ChevronsDownUp"
        :compact="compact"
        @invoke="actions.toggleSectionCollapsed"
      />
      <SpaceCanvasActionTrigger
        v-if="actions.focusIntent.value"
        :label="t('spaces.scenes.focus.selection')"
        :icon="Focus"
        :compact="compact"
        @invoke="actions.focus"
      />
    </template>
    <SpaceCanvasSelectionMenu :actions="actions" section-bar :node-tools-visible="minimal">
      <template #node-tools>
        <SpaceCanvasSelectionAiActions
          menu-item
          :can-ask="state.canAsk"
          :derivations="derivations"
          @ask="actions.ask"
          @invoke-derivation="emit('invokeDerivation', $event)"
        />
        <SpaceCanvasActionTrigger
          :label="t('spaces.canvas.sections.fitToContents')"
          :icon="Shrink"
          menu-item
          :disabled="!state.canFitSection"
          @invoke="actions.fitSection"
        />
        <SpaceCanvasActionTrigger
          :label="t(section?.collapsed ? 'spaces.canvas.sections.expand' : 'spaces.canvas.sections.collapse')"
          :icon="section?.collapsed ? ChevronsUpDown : ChevronsDownUp"
          menu-item
          @invoke="actions.toggleSectionCollapsed"
        />
        <SpaceCanvasActionTrigger
          v-if="actions.focusIntent.value"
          :label="t('spaces.scenes.focus.selection')"
          :icon="Focus"
          menu-item
          @invoke="actions.focus"
        />
      </template>
    </SpaceCanvasSelectionMenu>
    <SpaceCanvasNodeAccessActions
      v-if="actions.exportTarget.value || actions.canPublish.value"
      :export-target="actions.exportTarget.value"
      :show-info="false"
      :can-publish="actions.canPublish.value"
      @publish="actions.publish"
      @save="actions.exportFormat"
    />
  </SpaceCanvasActionToolbar>
</template>
