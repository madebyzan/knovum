<script setup lang="ts">
import {
  ChevronDown,
  Code2,
  CornerDownLeft,
  FileText,
  Folder,
  Hash,
  Image as ImageIcon,
  Inbox,
  Link2,
  Paperclip,
  Quote,
  StickyNote,
  X,
} from "@lucide/vue";
import { nextTick, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import QuickCaptureClipboardWhisper from "./QuickCaptureClipboardWhisper.vue";
import QuickCaptureDestinationPicker from "./QuickCaptureDestinationPicker.vue";
import QuickCaptureIntelligenceBar from "./QuickCaptureIntelligenceBar.vue";
import QuickCaptureStatusToast from "./QuickCaptureStatusToast.vue";
import { startPanelDragging } from "./quick-capture-ipc";
import { useQuickCaptureSession } from "./use-quick-capture-session";

const { t } = useI18n();
const composerRef = shallowRef<HTMLTextAreaElement | null>(null);

function focusInput() {
  void nextTick(() => composerRef.value?.focus());
}

const session = useQuickCaptureSession(focusInput);

function handleKeydown(event: KeyboardEvent) {
  const mod = event.metaKey || event.ctrlKey;
  if (event.key === "Escape") {
    event.preventDefault();
    void session.dismissPanel();
    return;
  }
  if (mod && event.key.toLowerCase() === "k") {
    event.preventDefault();
    session.pickerOpen.value = !session.pickerOpen.value;
    if (!session.pickerOpen.value) focusInput();
    return;
  }
  if (mod && event.key.toLowerCase() === "o" && session.receipt.value && !session.receipt.value.undone) {
    event.preventDefault();
    void session.openInMain();
    return;
  }
  if (mod && event.key === "Enter") {
    event.preventDefault();
    void session.submit(event.shiftKey);
    return;
  }
  if (
    event.key === "Tab" &&
    !event.shiftKey &&
    !session.pickerOpen.value &&
    session.suggestedDestination.value
  ) {
    event.preventDefault();
    session.acceptSuggestion();
  }
}

function handlePaste(event: ClipboardEvent) {
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) {
        event.preventDefault();
        session.handleImagePaste(file);
        return;
      }
    }
  }
}
</script>

<template>
  <div
    class="relative flex h-screen w-screen flex-col overflow-hidden rounded-2xl border border-stroke-default bg-surface-panel text-fg-primary shadow-2xl"
    @keydown="handleKeydown"
  >
    <!-- Whisper-quiet draggable context header -->
    <header
      class="flex shrink-0 items-center justify-between gap-2 border-b border-stroke-divider px-3.5 py-2.5"
      @mousedown.self="startPanelDragging"
    >
      <div class="flex min-w-0 items-center gap-2">
        <button
          type="button"
          data-testid="qc-destination-trigger"
          class="inline-flex max-w-xs items-center gap-1.5 rounded-lg border border-stroke-default bg-surface-muted px-2.5 py-1 text-caption font-medium text-fg-primary transition-colors hover:border-stroke-default-hover hover:bg-surface-control-hover"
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
          <kbd class="ml-0.5 font-mono text-[10px] text-fg-tertiary">⌘K</kbd>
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
      @close="session.pickerOpen.value = false; focusInput()"
    />

    <QuickCaptureClipboardWhisper
      v-if="session.hasClipboardWhisper.value && session.clipboardSnapshot.value"
      :snapshot="session.clipboardSnapshot.value"
      @insert="session.insertClipboardContent"
      @dismiss="session.dismissClipboardWhisper"
    />

    <!-- Multimodal Composer -->
    <main class="relative flex min-h-0 flex-1 flex-col px-4 py-3">
      <textarea
        ref="composerRef"
        v-model="session.inputText.value"
        data-testid="qc-composer"
        :placeholder="t('quickCapture.composer.placeholder')"
        class="min-h-0 w-full flex-1 resize-none bg-transparent text-[15px] leading-relaxed text-fg-primary outline-none placeholder:text-fg-tertiary"
        @paste="handlePaste"
      />

      <!-- Attached Image Preview -->
      <div
        v-if="session.attachedImage.value"
        class="mt-2 flex items-center gap-2.5 rounded-lg border border-stroke-default bg-surface-muted p-2"
      >
        <img
          :src="session.attachedImage.value.base64Data"
          alt=""
          class="size-11 rounded object-cover"
        />
        <div class="min-w-0 flex-1">
          <div class="truncate text-caption font-medium text-fg-primary">
            {{ session.attachedImage.value.fileName }}
          </div>
          <div v-if="session.attachedImage.value.width" class="text-[11px] text-fg-tertiary">
            {{ session.attachedImage.value.width }}×{{ session.attachedImage.value.height }}
          </div>
        </div>
        <button
          type="button"
          class="rounded p-1 text-fg-tertiary hover:bg-surface-control-hover hover:text-fg-primary"
          @click="session.removeAttachedImage"
        >
          <X class="size-3.5" />
        </button>
      </div>

      <!-- Attached Files -->
      <div v-if="session.attachedFiles.value.length > 0" class="mt-2 flex flex-wrap gap-1.5">
        <span
          v-for="file in session.attachedFiles.value"
          :key="file.filePath"
          class="inline-flex max-w-full items-center gap-1.5 rounded-md border border-stroke-default bg-surface-muted px-2 py-1 text-caption text-fg-secondary"
        >
          <FileText class="size-3 shrink-0 text-fg-tertiary" />
          <span class="truncate">{{ file.fileName }}</span>
          <button
            type="button"
            class="text-fg-tertiary hover:text-fg-primary"
            @click="session.removeAttachedFile(file.filePath)"
          >
            <X class="size-3" />
          </button>
        </span>
      </div>

      <!-- Extracted #tag Chips -->
      <div v-if="session.parsedTags.value.length > 0" class="mt-2 flex flex-wrap gap-1.5">
        <span
          v-for="tag in session.parsedTags.value"
          :key="tag"
          class="inline-flex items-center gap-0.5 rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-medium text-fg-secondary"
        >
          <Hash class="size-2.5 text-fg-tertiary" />
          {{ tag }}
        </span>
      </div>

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
      @open-duplicate="(spaceId, nodeId) => session.openInMain(spaceId, nodeId)"
      @accept-suggestion="session.acceptSuggestion"
    />

    <QuickCaptureStatusToast
      v-if="session.receipt.value"
      :receipt="session.receipt.value"
      @undo="session.undoLastCapture"
      @open-in-main="session.openInMain()"
      @interact="session.pauseAutoHide"
    />

    <!-- Footer Action Bar -->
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
          <kbd class="ml-1 font-mono text-[10px] text-fg-tertiary">⌘⇧↵</kbd>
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
