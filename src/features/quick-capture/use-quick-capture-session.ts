import { useTimeoutFn } from "@vueuse/core";
import { computed, onMounted, onUnmounted, shallowRef, watch } from "vue";

import type { QuickCaptureDestination } from "../../shared/contracts/generated/spaces/QuickCaptureDestination";
import { syncQuickCaptureAppearance } from "./quick-capture-appearance";
import { detectCaptureKind, extractInlineTags } from "./quick-capture-classifier";
import {
  executeQuickCaptureEditingCommand,
  hideQuickCaptureWindow,
  listDestinations,
  listenQuickCaptureMenuCommand,
  listenQuickCaptureOpened,
  openCapturedNodeInMain,
  resizeQuickCaptureWindow,
  resolveEditingMenuCommand,
  startPanelDragging,
} from "./quick-capture-ipc";
import {
  canUndoCaptureReceipt,
  executeQuickCaptureSubmission,
  undoQuickCaptureReceipt,
  type CaptureReceipt,
  type SelectedDestination,
} from "./quick-capture-submission";
import { useQuickCaptureAttachments } from "./use-quick-capture-attachments";
import { useQuickCaptureIntelligence } from "./use-quick-capture-intelligence";

const AUTO_HIDE_DELAY_MS = 1650;
const DESTINATION_FLASH_MS = 560;

function destinationFromInbox(inbox: QuickCaptureDestination): SelectedDestination {
  return {
    spaceId: inbox.spaceId,
    spaceTitle: inbox.title,
    isInbox: true,
    sectionId: null,
    sectionTitle: null,
  };
}

export function useQuickCaptureSession(focusInput: () => void) {
  const inputText = shallowRef("");
  const isComposing = shallowRef(false);
  const sourceApp = shallowRef<string | null>(null);
  const destinations = shallowRef<QuickCaptureDestination[]>([]);
  const selectedDestination = shallowRef<SelectedDestination>({
    spaceId: null,
    spaceTitle: "Inbox",
    isInbox: true,
    sectionId: null,
    sectionTitle: null,
  });
  const destinationPinned = shallowRef(false);
  const destinationHighlighted = shallowRef(false);
  const pickerOpen = shallowRef(false);
  const saving = shallowRef(false);
  const errorMessage = shallowRef<string | null>(null);
  const receipt = shallowRef<CaptureReceipt | null>(null);

  let lastSubmittedText = "";
  const unlisteners: Array<() => void> = [];

  const attachments = useQuickCaptureAttachments({ inputText, focusInput });
  const intelligence = useQuickCaptureIntelligence({
    inputText,
    isComposing,
    destinations,
    selectedDestination,
    destinationPinned,
  });
  const autoHide = useTimeoutFn(
    () => void hideQuickCaptureWindow({ restoreFocus: true }),
    AUTO_HIDE_DELAY_MS,
    {
      immediate: false,
    },
  );
  const clearDestFlash = useTimeoutFn(() => (destinationHighlighted.value = false), DESTINATION_FLASH_MS, {
    immediate: false,
  });

  const parsedTags = computed(() => extractInlineTags(inputText.value).tags);
  const detectedKind = computed(() =>
    detectCaptureKind(inputText.value, attachments.attachedImage.value, attachments.attachedFiles.value),
  );
  const hasClipboardWhisper = computed(() => receipt.value === null && attachments.hasClipboardWhisper.value);
  const canSubmit = computed(() => !saving.value && attachments.hasComposerContent.value);

  watch(inputText, (value, prevValue) => {
    if (!saving.value && receipt.value && value.length > 0) receipt.value = null;
    if (prevValue.trim().length > 0 && value.trim().length === 0) destinationPinned.value = false;
  });

  function clearComposer() {
    inputText.value = "";
    attachments.clearAttachments();
    errorMessage.value = null;
    intelligence.clearIntelligence();
  }

  function refreshOnOpen(nextSourceApp: string | null) {
    autoHide.stop();
    sourceApp.value = nextSourceApp;
    pickerOpen.value = false;
    errorMessage.value = null;
    receipt.value = null;
    if (!attachments.hasComposerContent.value) destinationPinned.value = false;
    focusInput();

    void syncQuickCaptureAppearance().catch(() => undefined);
    void attachments.refreshClipboard().catch(() => undefined);
    void listDestinations()
      .then((list) => {
        destinations.value = list;
        const inbox = list.find((item) => item.kind === "inbox");
        if (!destinationPinned.value && inbox) selectedDestination.value = destinationFromInbox(inbox);
      })
      .catch(() => undefined);
  }

  function togglePicker() {
    pickerOpen.value = !pickerOpen.value;
    if (!pickerOpen.value) focusInput();
  }

  function handleMenuCommand(commandId: string) {
    if (commandId === "shell.command-palette") {
      togglePicker();
      return;
    }
    const editingCommand = resolveEditingMenuCommand(commandId);
    if (!editingCommand) return;
    const snap = attachments.clipboardSnapshot.value;
    if (editingCommand === "paste" && !pickerOpen.value && hasClipboardWhisper.value && snap?.files.length) {
      attachments.insertClipboardContent();
      return;
    }
    void executeQuickCaptureEditingCommand(editingCommand);
  }

  function applyDestination(next: SelectedDestination, options: { pinned: boolean }) {
    selectedDestination.value = next;
    destinationPinned.value = options.pinned;
    pickerOpen.value = false;
    focusInput();
  }

  function selectDestination(next: SelectedDestination) {
    applyDestination(next, { pinned: true });
  }

  function acceptSuggestion() {
    const suggestion = intelligence.suggestedDestination.value;
    if (!suggestion) return;
    const isInbox = destinations.value.some(
      (item) => item.spaceId === suggestion.spaceId && item.kind === "inbox",
    );
    applyDestination(
      {
        spaceId: suggestion.spaceId,
        spaceTitle: suggestion.spaceTitle,
        isInbox,
        sectionId: null,
        sectionTitle: null,
      },
      { pinned: false },
    );
    destinationHighlighted.value = true;
    clearDestFlash.start();
  }

  async function submit(options?: { keepOpen?: boolean }) {
    if (!canSubmit.value) return;
    saving.value = true;
    errorMessage.value = null;
    autoHide.stop();
    const submittedText = inputText.value;
    try {
      receipt.value = await executeQuickCaptureSubmission({
        inputText: submittedText,
        attachedImage: attachments.attachedImage.value,
        attachedFiles: attachments.attachedFiles.value,
        destination: selectedDestination.value,
        sourceApp: sourceApp.value,
      });
      lastSubmittedText = submittedText;
      clearComposer();
      if (options?.keepOpen) focusInput();
      else autoHide.start();
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error);
    } finally {
      saving.value = false;
    }
  }

  async function undoLastCapture() {
    const current = receipt.value;
    if (!current || !canUndoCaptureReceipt(current)) return;
    autoHide.stop();
    try {
      await undoQuickCaptureReceipt(current);
      receipt.value = { ...current, undone: true };
      if (!inputText.value && lastSubmittedText) inputText.value = lastSubmittedText;
      focusInput();
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error);
    }
  }

  async function openInMainWindow(spaceId?: string, nodeId?: string) {
    autoHide.stop();
    const targetSpace = spaceId ?? receipt.value?.primaryOutcome.spaceId;
    const targetNode = nodeId ?? receipt.value?.primaryOutcome.nodeId;
    if (!targetSpace) return;
    await openCapturedNodeInMain(targetSpace, targetNode);
  }

  async function dismissPanel() {
    if (pickerOpen.value) {
      pickerOpen.value = false;
      focusInput();
      return;
    }
    autoHide.stop();
    await hideQuickCaptureWindow({ restoreFocus: true });
  }

  onMounted(async () => {
    unlisteners.push(
      await listenQuickCaptureOpened((payload) => refreshOnOpen(payload.sourceApp)),
      await listenQuickCaptureMenuCommand(handleMenuCommand),
    );
    refreshOnOpen(null);
  });

  onUnmounted(() => {
    autoHide.stop();
    clearDestFlash.stop();
    for (const unlisten of unlisteners) unlisten();
  });

  return {
    inputText,
    isComposing,
    sourceApp,
    destinations,
    selectedDestination,
    destinationHighlighted,
    pickerOpen,
    saving,
    errorMessage,
    hasClipboardWhisper,
    receipt,
    parsedTags,
    detectedKind,
    canSubmit,
    togglePicker,
    selectDestination,
    acceptSuggestion,
    submit,
    undoLastCapture,
    openInMainWindow,
    dismissPanel,
    pauseAutoHide: autoHide.stop,
    resizeWindow: resizeQuickCaptureWindow,
    startDragging: startPanelDragging,
    attachedImage: attachments.attachedImage,
    attachedFiles: attachments.attachedFiles,
    clipboardSnapshot: attachments.clipboardSnapshot,
    insertClipboardContent: attachments.insertClipboardContent,
    dismissClipboardWhisper: attachments.dismissClipboardWhisper,
    removeAttachedImage: attachments.removeAttachedImage,
    removeAttachedFile: attachments.removeAttachedFile,
    browseFiles: attachments.browseFiles,
    handleImagePaste: attachments.handleImagePaste,
    duplicateMatch: intelligence.duplicateMatch,
    suggestedDestination: intelligence.suggestedDestination,
    isMatching: intelligence.isMatching,
    dismissSuggestion: intelligence.dismissSuggestion,
  };
}
