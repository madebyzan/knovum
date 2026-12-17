<script setup lang="ts">
import {
  ChevronDown,
  Code2,
  CornerDownLeft,
  FileText,
  Folder,
  Image as ImageIcon,
  Inbox,
  Link2,
  Paperclip,
  Quote,
  StickyNote,
} from "@lucide/vue";
import { nextTick, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { isMac } from "../../foundation/desktop/host-platform";
import QuickCaptureAttachments from "./presentation/QuickCaptureAttachments.vue";
import QuickCaptureClipboardWhisper from "./presentation/QuickCaptureClipboardWhisper.vue";
import QuickCaptureDestinationPicker from "./presentation/QuickCaptureDestinationPicker.vue";
import QuickCaptureIntelligenceBar from "./presentation/QuickCaptureIntelligenceBar.vue";
import QuickCaptureStatusToast from "./presentation/QuickCaptureStatusToast.vue";
import { useQuickCaptureSession } from "./use-quick-capture-session";

const { t } = useI18n();
const composerRef = shallowRef<HTMLTextAreaElement | null>(null);
const pickerShortcutLabel = isMac() ? "⌘K" : "Ctrl+K";
const saveContinueShortcutLabel = isMac() ? "⌘⇧↵" : "Ctrl+Shift+↵";

function focusInput() {
  void nextTick(() => composerRef.value?.focus());
}

const session = useQuickCaptureSession(focusInput);

function closePickerIfOpen() {
  if (!session.pickerOpen.value) return;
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
  if (event.key === "Enter") {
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
    class="relative flex h-screen w-screen flex-col overflow-hidden border border-stroke-default bg-surface-panel text-fg-primary"
    @keydown="handleKeydown"
    @mousedown="closePickerIfOpen"
  >
    <header
      class="flex shrink-0 items-center justify-between gap-2 border-b border-stroke-divider px-3.5 py-2.5"
      @mousedown.self="session.startDragging"
    >
      <div class="flex min-w-0 items-center gap-2">
        <button
          type="button"
          data-testid="qc-destination-trigger"
          class="inline-flex max-w-xs items-center gap-1.5 rounded-lg border border-stroke-default bg-surface-muted px-2.5 py-1 text-caption font-medium text-fg-primary transition-colors hover:border-stroke-default-hover hover:bg-surface-control-hover"
          @mousedown.stop
          @click="session.pickerOpen.value = !session.pickerOpen.value"
        >
          <Inbox v-if="session.selectedDestination.value.isInbox" class="size-3.5 shrink-0 text-fg-tertiary" />
          <Folder v-else class="size-3.5 shrink-0 text-fg-tertiary" />
          <span class="truncate">
            {{ session.selectedDestination.value.spaceTitle }}
            <template v-if="session.selectedDestination.value.sectionTitle">
              / {{ session.selectedDestination.value.sectionTitle }}
            </template>
          </span>
          <kbd class="ml-0.5 font-mono text-[10px] text-fg-tertiary">{{ pickerShortcutLabel }}</kbd>
          <ChevronDown class="size-3 shrink-0 text-fg-tertiary" />
        </button>

        <span
          v-if="session.sourceApp.value"
          class="truncate rounded-md bg-surface-muted px-2 py-0.5 text-[11px] text-fg-tertiary"
        >
          {{ t("quickCapture.context.fromApp", { app: session.sourceApp.value }) }}
        </span>
      </div>

      <button
        type="button"
        class="rounded-md px-1.5 py-0.5 font-mono text-[11px] text-fg-tertiary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @click="session.dismissPanel()"
      >
        Esc
      </button>
    </header>

    <QuickCaptureDestinationPicker
      v-if="session.pickerOpen.value"
      :destinations="session.destinations.value"
      :selected="session.selectedDestination.value"
      @select="session.selectDestination"
      @close="closePickerIfOpen"
    />

    <QuickCaptureClipboardWhisper
      v-if="session.hasClipboardWhisper.value && session.clipboardSnapshot.value"
      :snapshot="session.clipboardSnapshot.value"
      @insert="session.insertClipboardContent"
      @dismiss="session.dismissClipboardWhisper"
    />

    <main class="relative flex min-h-0 flex-1 flex-col px-4 py-3">
      <textarea
        ref="composerRef"
        v-model="session.inputText.value"
        data-testid="qc-composer"
        :placeholder="t('quickCapture.composer.placeholder')"
        class="min-h-[88px] w-full flex-1 resize-none bg-transparent text-[15px] leading-relaxed text-fg-primary outline-none placeholder:text-fg-tertiary"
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
        class="pointer-events-none absolute inset-2 flex items-center justify-center rounded-xl border-2 border-dashed border-stroke-accent bg-surface-overlay text-caption font-medium text-fg-primary"
      >
        {{ t("quickCapture.composer.dropFiles") }}
      </div>
    </main>

    <div
      v-if="session.errorMessage.value"
      class="mx-4 mb-2 rounded-lg border border-stroke-danger bg-surface-danger-subtle px-3 py-1.5 text-caption text-fg-danger"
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

    <footer class="flex shrink-0 items-center justify-between gap-2 border-t border-stroke-divider px-3.5 py-2.5">
      <div class="flex items-center gap-2">
        <button
          type="button"
          data-testid="qc-attach-file"
          class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-caption text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
          @click="session.browseFiles"
        >
          <Paperclip class="size-3.5" />
          {{ t("quickCapture.actions.attach") }}
        </button>

        <span class="inline-flex items-center gap-1 rounded-md bg-surface-muted px-2 py-0.5 text-[11px] text-fg-tertiary">
          <Link2 v-if="session.detectedKind.value === 'webpage'" class="size-3" />
          <Code2 v-else-if="session.detectedKind.value === 'code'" class="size-3" />
          <Quote v-else-if="session.detectedKind.value === 'selection'" class="size-3" />
          <ImageIcon v-else-if="session.detectedKind.value === 'image'" class="size-3" />
          <FileText v-else-if="session.detectedKind.value === 'file'" class="size-3" />
          <StickyNote v-else class="size-3" />
          {{ t(`quickCapture.kinds.${session.detectedKind.value}`) }}
        </span>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          :disabled="!session.canSubmit.value"
          class="rounded-lg px-2.5 py-1 text-caption text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
          @click="session.submit(true)"
        >
          {{ t("quickCapture.actions.saveAndContinue") }}
          <kbd class="ml-1 font-mono text-[10px] text-fg-tertiary">{{ saveContinueShortcutLabel }}</kbd>
        </button>

        <button
          type="button"
          data-testid="qc-submit"
          :disabled="!session.canSubmit.value"
          class="inline-flex items-center gap-1.5 rounded-lg bg-surface-inverse px-3 py-1.5 text-caption font-medium text-fg-inverse transition-opacity hover:opacity-90 disabled:opacity-40"
          @click="session.submit(false)"
        >
          {{ session.saving.value ? t("quickCapture.actions.saving") : t("quickCapture.actions.save") }}
          <CornerDownLeft class="size-3" />
        </button>
      </div>
    </footer>
  </div>
</template>
