<script setup lang="ts">
import { Paperclip } from "@lucide/vue";
import { nextTick, onMounted, onUnmounted, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { isMac } from "../../foundation/desktop/host-platform";
import QuickCaptureAttachments from "./presentation/QuickCaptureAttachments.vue";
import QuickCaptureClipboardWhisper from "./presentation/QuickCaptureClipboardWhisper.vue";
import QuickCaptureDestinationPicker from "./presentation/QuickCaptureDestinationPicker.vue";
import QuickCaptureHeader from "./presentation/QuickCaptureHeader.vue";
import QuickCaptureIntelligenceBar from "./presentation/QuickCaptureIntelligenceBar.vue";
import QuickCaptureStatusToast from "./presentation/QuickCaptureStatusToast.vue";
import { useQuickCaptureSession } from "./use-quick-capture-session";

const COMPOSER_MIN_HEIGHT = 76;
const COMPOSER_MAX_HEIGHT = 200;

const { t } = useI18n();
const panelRef = shallowRef<HTMLDivElement | null>(null);
const composerRef = shallowRef<HTMLTextAreaElement | null>(null);
const pickerShortcutLabel = isMac() ? "⌘K" : "Ctrl+K";
const saveShortcutLabel = isMac() ? "⌘↵" : "Ctrl+↵";
const saveContinueShortcutLabel = isMac() ? "⌘⇧↵" : "Ctrl+Shift+↵";

let panelObserver: ResizeObserver | null = null;

function syncComposerHeight() {
  const el = composerRef.value;
  if (!el) return;
  el.style.height = `${COMPOSER_MIN_HEIGHT}px`;
  const next = Math.min(COMPOSER_MAX_HEIGHT, Math.max(COMPOSER_MIN_HEIGHT, el.scrollHeight));
  el.style.height = `${next}px`;
}

function focusInput() {
  void nextTick(() => {
    syncComposerHeight();
    composerRef.value?.focus();
  });
}

const session = useQuickCaptureSession(focusInput);

watch(
  () => session.inputText.value,
  () => {
    void nextTick(syncComposerHeight);
  },
);

function syncWindowHeight() {
  const el = panelRef.value;
  if (!el) return;
  const height = el.getBoundingClientRect().height;
  if (height > 0) void session.resizeWindow(height);
}

onMounted(() => {
  syncComposerHeight();
  syncWindowHeight();
  if (panelRef.value && typeof globalThis.ResizeObserver === "function") {
    panelObserver = new globalThis.ResizeObserver(() => {
      syncWindowHeight();
    });
    panelObserver.observe(panelRef.value);
  }
});

onUnmounted(() => {
  panelObserver?.disconnect();
  panelObserver = null;
});

function closePicker() {
  session.pickerOpen.value = false;
  focusInput();
}

function handleModShortcut(event: KeyboardEvent): boolean {
  const key = event.key.toLowerCase();
  if (key === "k") {
    event.preventDefault();
    session.pickerOpen.value = !session.pickerOpen.value;
    if (!session.pickerOpen.value) focusInput();
    return true;
  }
  if (key === "o" && session.receipt.value && !session.receipt.value.undone) {
    event.preventDefault();
    void session.openInMainWindow();
    return true;
  }
  if (event.key === "Enter" && !session.pickerOpen.value) {
    event.preventDefault();
    void session.submit(event.shiftKey);
    return true;
  }
  return false;
}

function handleKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "Escape") {
    event.preventDefault();
    void session.dismissPanel();
    return;
  }
  if ((event.metaKey || event.ctrlKey) && handleModShortcut(event)) return;
  const canAcceptSuggestion =
    event.key === "Tab" &&
    !event.shiftKey &&
    !session.pickerOpen.value &&
    session.suggestedDestination.value !== null;
  if (canAcceptSuggestion) {
    event.preventDefault();
    session.acceptSuggestion();
  }
}

function handlePaste(event: ClipboardEvent) {
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (!item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (file) {
      event.preventDefault();
      session.handleImagePaste(file);
      return;
    }
  }
}
</script>

<template>
  <div
    ref="panelRef"
    class="relative flex w-full flex-col overflow-hidden rounded-[14px] border border-stroke-strong/70 bg-surface-raised text-fg-primary"
    @keydown="handleKeydown"
  >
    <QuickCaptureDestinationPicker
      v-if="session.pickerOpen.value"
      :destinations="session.destinations.value"
      :selected="session.selectedDestination.value"
      @select="session.selectDestination"
      @close="closePicker"
      @drag-start="session.startDragging"
    />

    <template v-else>
      <QuickCaptureHeader
        :destination="session.selectedDestination.value"
        :source-app="session.sourceApp.value"
        :detected-kind="session.detectedKind.value"
        @open-picker="session.pickerOpen.value = true"
        @dismiss="session.dismissPanel()"
        @drag-start="session.startDragging"
      />

      <main class="relative flex flex-col px-4 pt-1 pb-2.5">
        <textarea
          ref="composerRef"
          v-model="session.inputText.value"
          data-testid="qc-composer"
          :placeholder="t('quickCapture.composer.placeholder')"
          class="min-h-[76px] max-h-[200px] w-full resize-none overflow-y-auto bg-transparent text-[15px] leading-[1.6] text-fg-primary outline-none placeholder:text-fg-tertiary"
          @paste="handlePaste"
        />

        <QuickCaptureAttachments
          :image="session.attachedImage.value"
          :files="session.attachedFiles.value"
          :tags="session.parsedTags.value"
          @remove-image="session.removeAttachedImage"
          @remove-file="session.removeAttachedFile"
        />

        <div
          v-if="session.dragHovering.value"
          class="pointer-events-none absolute inset-2 flex items-center justify-center rounded-panel border border-dashed border-stroke-accent bg-surface-accent-subtle/90 text-caption font-medium text-fg-accent"
        >
          {{ t("quickCapture.composer.dropFiles") }}
        </div>
      </main>

      <QuickCaptureClipboardWhisper
        v-if="session.hasClipboardWhisper.value && session.clipboardSnapshot.value"
        :snapshot="session.clipboardSnapshot.value"
        @insert="session.insertClipboardContent"
        @dismiss="session.dismissClipboardWhisper"
      />

      <div
        v-if="session.errorMessage.value"
        class="mx-4 mb-2.5 rounded-md border border-stroke-danger bg-surface-danger-subtle px-2.5 py-1.5 text-caption text-fg-danger"
      >
        {{ session.errorMessage.value }}
      </div>

      <QuickCaptureIntelligenceBar
        :duplicate="session.duplicateMatch.value"
        :suggestion="session.suggestedDestination.value"
        @open-duplicate="(spaceId, nodeId) => session.openInMainWindow(spaceId, nodeId)"
        @accept-suggestion="session.acceptSuggestion"
      />

      <QuickCaptureStatusToast
        v-if="session.receipt.value"
        :receipt="session.receipt.value"
        @undo="session.undoLastCapture"
        @open-in-main-window="session.openInMainWindow()"
        @pause-auto-hide="session.pauseAutoHide"
      />

      <footer
        class="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-stroke-divider bg-surface-panel/70 px-3.5"
        @mousedown.self="session.startDragging"
      >
        <div class="flex items-center gap-1">
          <button
            type="button"
            data-testid="qc-attach-file"
            class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-caption text-fg-secondary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-primary"
            @click="session.browseFiles"
          >
            <Paperclip class="size-3.5 text-fg-tertiary" />
            <span>{{ t("quickCapture.actions.attach") }}</span>
          </button>

          <button
            type="button"
            class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-caption-sm text-fg-tertiary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-secondary"
            @click="session.pickerOpen.value = true"
          >
            <kbd class="font-mono text-[10px]">{{ pickerShortcutLabel }}</kbd>
          </button>
        </div>

        <div class="flex items-center gap-1.5">
          <button
            v-if="session.canSubmit.value"
            type="button"
            class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-caption text-fg-secondary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-primary"
            @click="session.submit(true)"
          >
            <span>{{ t("quickCapture.actions.saveAndContinue") }}</span>
            <kbd class="font-mono text-[10px] text-fg-tertiary">{{ saveContinueShortcutLabel }}</kbd>
          </button>

          <button
            type="button"
            data-testid="qc-submit"
            :disabled="!session.canSubmit.value"
            class="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-caption font-medium transition-all duration-150 ease-standard"
            :class="
              session.canSubmit.value
                ? 'bg-surface-inverse text-fg-inverse shadow-control hover:opacity-90'
                : 'bg-surface-control text-fg-tertiary'
            "
            @click="session.submit(false)"
          >
            <span>
              {{ session.saving.value ? t("quickCapture.actions.saving") : t("quickCapture.actions.save") }}
            </span>
            <kbd class="font-mono text-[10px] opacity-75">{{ saveShortcutLabel }}</kbd>
          </button>
        </div>
      </footer>
    </template>
  </div>
</template>
