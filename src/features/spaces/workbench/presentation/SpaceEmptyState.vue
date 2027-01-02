<script setup lang="ts">
import { BookOpen, FileText, Globe, Mic, StickyNote, Upload } from "@lucide/vue";
import { computed, inject, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { toast } from "../../../../shared/ui/toast";
import UiKbd from "../../../../shared/ui/UiKbd.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import { createContextDock } from "../../canvas/host/use-context-dock";
import { useNodeOperationGate } from "../../canvas/host/use-node-operation-gate";
import { getCanvasEditorSession } from "../../session/canvas/editor-session";
import { useSpaceStore } from "../../session/space-store";
import SpaceAddWebsiteDialog from "./creation/SpaceAddWebsiteDialog.vue";
import { useAddMenu } from "./creation/use-add-menu";
import { useCanvasTextCreation } from "./use-canvas-text-creation";

const props = withDefaults(defineProps<{ leftInsetPx?: number }>(), { leftInsetPx: 0 });

const { t } = useI18n();
const store = useSpaceStore();
const nodeOperations = useNodeOperationGate();
const editorSession = getCanvasEditorSession();
const createText = useCanvasTextCreation();
const { websiteOpen, website, normalizedWebsite, addMarkdown, importFromPicker, addWebsite } = useAddMenu();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const dock = rightSidebar ? createContextDock(rightSidebar) : undefined;
const loadingSample = shallowRef(false);

const stageStyle = computed(() => ({
  left: `calc(var(--workspace-leading-edge, 0px) + ${Math.round(Math.max(0, props.leftInsetPx))}px)`,
  right: "var(--workspace-trailing-edge, 0px)",
}));

async function createNote() {
  if (!nodeOperations.allows("create")) return;
  const editor = editorSession.activeEditor.value;
  const point = editor ? editor.visibleCenter() : store.nextInsertionPoint();
  await createText("note", point);
}

function openWebsiteDialog() {
  if (nodeOperations.allows("create")) websiteOpen.value = true;
}

async function beginAudioRecording() {
  if (!nodeOperations.allows("create")) return;
  try {
    await store.beginAudioRecording();
  } catch (error) {
    toast.error(t("spaces.media.recording.startFailed"), { description: getErrorMessage(error) });
  }
}

async function handleLoadSample() {
  if (loadingSample.value || !nodeOperations.allows("create")) return;
  loadingSample.value = true;
  try {
    await store.importSampleSpace();
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    loadingSample.value = false;
  }
}

const primaryActions = computed(() => [
  {
    id: "import",
    icon: Upload,
    label: t("spaces.space.empty.actions.importTitle"),
    shortcut: undefined,
    action: (): void => void importFromPicker(),
  },
  {
    id: "website",
    icon: Globe,
    label: t("spaces.space.empty.actions.websiteTitle"),
    shortcut: undefined,
    action: openWebsiteDialog,
  },
  {
    id: "note",
    icon: StickyNote,
    label: t("spaces.space.empty.actions.noteTitle"),
    shortcut: "N",
    action: (): void => void createNote(),
  },
  {
    id: "document",
    icon: FileText,
    label: t("spaces.space.empty.actions.documentTitle"),
    shortcut: undefined,
    action: addMarkdown,
  },
]);

const secondaryActions = computed(() => [
  {
    id: "audio",
    icon: Mic,
    label: t("spaces.space.empty.actions.recordAudio"),
    disabled: false,
    action: (): void => void beginAudioRecording(),
  },
  ...(dock
    ? [
        {
          id: "ask",
          icon: UiKnovumAiIcon,
          label: t("spaces.space.empty.actions.askTitle"),
          disabled: false,
          action: (): void => dock.openAsk(),
        },
      ]
    : []),
  {
    id: "sample",
    icon: BookOpen,
    label: t("spaces.space.empty.loadSample"),
    disabled: loadingSample.value,
    action: (): void => void handleLoadSample(),
  },
]);
</script>

<template>
  <div
    class="pointer-events-none absolute inset-y-0 grid place-items-center p-6 select-none"
    :style="stageStyle"
  >
    <div class="flex max-w-[560px] -translate-y-4 flex-col items-center text-center">
      <p class="text-body-lg font-medium text-fg-secondary">
        {{ t("spaces.space.empty.prompt") }}
      </p>

      <div class="pointer-events-auto mt-4 flex flex-wrap items-center justify-center gap-2">
        <button
          v-for="item in primaryActions"
          :key="item.id"
          type="button"
          class="group inline-flex h-8 cursor-default items-center gap-1.5 rounded-lg border border-stroke-default bg-surface-canvas px-3 text-label text-fg-primary transition-colors duration-100 hover:border-stroke-strong hover:bg-surface-control-hover focus-visible:ring-1 focus-visible:ring-stroke-focus focus-visible:outline-none active:bg-surface-control-pressed"
          @click="item.action"
        >
          <component
            :is="item.icon"
            class="size-3.5 shrink-0 text-fg-tertiary group-hover:text-fg-primary"
            :stroke-width="1.6"
          />
          <span>{{ item.label }}</span>
          <UiKbd v-if="item.shortcut" :shortcut="item.shortcut" variant="badge" class="ml-0.5" />
        </button>
      </div>

      <div
        class="pointer-events-auto mt-3.5 flex flex-wrap items-center justify-center gap-1 text-caption text-fg-tertiary"
      >
        <template v-for="(item, index) in secondaryActions" :key="item.id">
          <span v-if="index > 0" aria-hidden="true" class="px-0.5 text-fg-tertiary/45">·</span>
          <button
            type="button"
            :disabled="item.disabled"
            class="inline-flex h-7 cursor-default items-center gap-1.5 rounded-md px-2 text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:ring-1 focus-visible:ring-stroke-focus focus-visible:outline-none active:bg-surface-control-pressed disabled:opacity-40"
            @click="item.action"
          >
            <component :is="item.icon" class="size-3.5 shrink-0" :stroke-width="1.6" />
            <span>{{ item.label }}</span>
          </button>
        </template>
      </div>
    </div>
  </div>

  <SpaceAddWebsiteDialog
    v-model:open="websiteOpen"
    v-model:website="website"
    :can-submit="Boolean(normalizedWebsite) && nodeOperations.allows('create')"
    @submit="addWebsite"
  />
</template>
