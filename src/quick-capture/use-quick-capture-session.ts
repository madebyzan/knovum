import { computed, onMounted, onUnmounted, shallowRef, watch } from "vue";

import type { DuplicateNodeMatch } from "../shared/contracts/generated/spaces/DuplicateNodeMatch";
import type { QuickCaptureDestination } from "../shared/contracts/generated/spaces/QuickCaptureDestination";
import type { SpaceClipboardContent } from "../shared/contracts/generated/spaces/SpaceClipboardContent";
import { syncQuickCaptureAppearance } from "./quick-capture-appearance";
import {
  detectCaptureKind,
  extractInlineTags,
  extractPrimaryUrl,
  fileNameFromPath,
  type AttachedFileDraft,
  type AttachedImageDraft,
} from "./quick-capture-classifier";
import {
  hideQuickCaptureWindow,
  listDestinations,
  listenOsFileDrop,
  listenQuickCaptureOpened,
  matchQuickCaptureKnowledge,
  openCapturedNodeInMain,
  pickLocalFiles,
  readClipboardSnapshot,
} from "./quick-capture-ipc";
import {
  canUndoCaptureReceipt,
  executeQuickCaptureSubmission,
  undoQuickCaptureReceipt,
  type CaptureReceipt,
  type SelectedDestination,
} from "./quick-capture-submission";

export interface SuggestedDestination {
  readonly spaceId: string;
  readonly spaceTitle: string;
  readonly reasonTitle: string;
}

const MATCH_DEBOUNCE_MS = 220;
const AUTO_HIDE_DELAY_MS = 1650;

export function useQuickCaptureSession(focusInput: () => void) {
  const inputText = shallowRef("");
  const attachedImage = shallowRef<AttachedImageDraft | undefined>(undefined);
  const attachedFiles = shallowRef<AttachedFileDraft[]>([]);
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
  const pickerOpen = shallowRef(false);
  const dragHovering = shallowRef(false);
  const saving = shallowRef(false);
  const errorMessage = shallowRef<string | null>(null);
  const clipboardSnapshot = shallowRef<SpaceClipboardContent | null>(null);
  const clipboardDismissed = shallowRef(false);
  const duplicateMatch = shallowRef<DuplicateNodeMatch | null>(null);
  const suggestedDestination = shallowRef<SuggestedDestination | null>(null);
  const receipt = shallowRef<CaptureReceipt | null>(null);

  let matchTimer: ReturnType<typeof setTimeout> | undefined;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let matchGeneration = 0;
  let lastClipboardSignature = "";
  const unlisteners: Array<() => void> = [];

  const parsedTags = computed(() => extractInlineTags(inputText.value).tags);
  const detectedKind = computed(() =>
    detectCaptureKind(inputText.value, attachedImage.value, attachedFiles.value),
  );
  const canSubmit = computed(
    () =>
      !saving.value &&
      (inputText.value.trim().length > 0 ||
        attachedImage.value !== undefined ||
        attachedFiles.value.length > 0),
  );
  const hasClipboardWhisper = computed(() => {
    if (clipboardDismissed.value || !clipboardSnapshot.value) return false;
    const snap = clipboardSnapshot.value;
    return (
      Boolean(snap.text && snap.text.trim().length > 0) ||
      Boolean(snap.imageDataUrl) ||
      snap.files.length > 0
    );
  });

  function clearAutoHideTimer() {
    if (hideTimer !== undefined) {
      clearTimeout(hideTimer);
      hideTimer = undefined;
    }
  }

  function clearComposer() {
    inputText.value = "";
    attachedImage.value = undefined;
    attachedFiles.value = [];
    duplicateMatch.value = null;
    suggestedDestination.value = null;
    errorMessage.value = null;
  }

  function appendFilePaths(paths: readonly string[]) {
    if (paths.length === 0) return;
    const existing = new Set(attachedFiles.value.map((f) => f.filePath));
    const added = paths
      .filter((p) => !existing.has(p))
      .map((filePath) => ({ filePath, fileName: fileNameFromPath(filePath) }));
    if (added.length > 0) {
      attachedFiles.value = [...attachedFiles.value, ...added];
    }
  }

  async function refreshOnOpen(nextSourceApp: string | null) {
    clearAutoHideTimer();
    sourceApp.value = nextSourceApp;
    pickerOpen.value = false;
    errorMessage.value = null;
    if (receipt.value) {
      receipt.value = null;
    }
    const [, destResult, clipResult] = await Promise.allSettled([
      syncQuickCaptureAppearance(),
      listDestinations(),
      readClipboardSnapshot(),
    ]);
    if (destResult.status === "fulfilled") {
      destinations.value = destResult.value;
      const inbox = destResult.value.find((item) => item.kind === "inbox");
      if (!destinationPinned.value && inbox) {
        selectedDestination.value = {
          spaceId: inbox.spaceId,
          spaceTitle: inbox.title,
          isInbox: true,
          sectionId: null,
          sectionTitle: null,
        };
      }
    }
    if (clipResult.status === "fulfilled") {
      const snap = clipResult.value;
      const sig = `${snap.text ?? ""}|${snap.imageWidth ?? 0}x${snap.imageHeight ?? 0}|${snap.files.join(",")}`;
      if (sig !== lastClipboardSignature) {
        lastClipboardSignature = sig;
        clipboardDismissed.value = false;
      }
      clipboardSnapshot.value = snap;
    }
    focusInput();
  }

  function insertClipboardContent() {
    const snap = clipboardSnapshot.value;
    if (!snap) return;
    if (snap.files.length > 0) {
      attachedFiles.value = snap.files.map((filePath) => ({
        filePath,
        fileName: fileNameFromPath(filePath),
      }));
    } else if (snap.imageDataUrl) {
      attachedImage.value = {
        base64Data: snap.imageDataUrl,
        contentType: "image/png",
        fileName: `clipboard-${Date.now()}.png`,
        width: snap.imageWidth ?? undefined,
        height: snap.imageHeight ?? undefined,
      };
    } else if (snap.text?.trim()) {
      const current = inputText.value.trim();
      inputText.value = current ? `${current}\n${snap.text.trim()}` : snap.text.trim();
    }
    clipboardDismissed.value = true;
    focusInput();
  }

  function dismissClipboardWhisper() {
    clipboardDismissed.value = true;
  }

  function selectDestination(next: SelectedDestination) {
    selectedDestination.value = next;
    destinationPinned.value = true;
    pickerOpen.value = false;
    suggestedDestination.value = null;
    focusInput();
  }

  function acceptSuggestion() {
    const suggestion = suggestedDestination.value;
    if (!suggestion) return;
    const matched = destinations.value.find((d) => d.spaceId === suggestion.spaceId);
    selectDestination({
      spaceId: suggestion.spaceId,
      spaceTitle: suggestion.spaceTitle,
      isInbox: matched?.kind === "inbox",
      sectionId: null,
      sectionTitle: null,
    });
  }

  function removeAttachedImage() {
    attachedImage.value = undefined;
  }

  function removeAttachedFile(filePath: string) {
    attachedFiles.value = attachedFiles.value.filter((item) => item.filePath !== filePath);
  }

  async function browseFiles() {
    const paths = await pickLocalFiles();
    appendFilePaths(paths);
    if (paths.length > 0) focusInput();
  }

  function handleImagePaste(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      attachedImage.value = {
        base64Data: reader.result,
        contentType: file.type || "image/png",
        fileName: file.name || `pasted-${Date.now()}.png`,
      };
    };
    reader.readAsDataURL(file);
  }

  async function submit(keepOpen = false) {
    if (!canSubmit.value) return;
    saving.value = true;
    errorMessage.value = null;
    clearAutoHideTimer();
    try {
      receipt.value = await executeQuickCaptureSubmission({
        inputText: inputText.value,
        attachedImage: attachedImage.value,
        attachedFiles: attachedFiles.value,
        destination: selectedDestination.value,
        sourceApp: sourceApp.value,
      });
      clearComposer();
      if (!keepOpen) {
        hideTimer = setTimeout(() => {
          void hideQuickCaptureWindow(true);
        }, AUTO_HIDE_DELAY_MS);
      } else {
        focusInput();
      }
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error);
    } finally {
      saving.value = false;
    }
  }

  async function undoLastCapture() {
    const current = receipt.value;
    if (!current || !canUndoCaptureReceipt(current)) return;
    clearAutoHideTimer();
    try {
      await undoQuickCaptureReceipt(current);
      receipt.value = { ...current, undone: true };
      focusInput();
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error);
    }
  }

  async function openInMainWindow(spaceId?: string, nodeId?: string) {
    clearAutoHideTimer();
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
    clearAutoHideTimer();
    await hideQuickCaptureWindow(true);
  }

  watch(inputText, (value) => {
    if (matchTimer !== undefined) clearTimeout(matchTimer);
    const trimmed = value.trim();
    if (trimmed.length < 4) {
      duplicateMatch.value = null;
      suggestedDestination.value = null;
      return;
    }
    const gen = ++matchGeneration;
    matchTimer = setTimeout(async () => {
      try {
        const res = await matchQuickCaptureKnowledge({
          url: extractPrimaryUrl(trimmed) ?? null,
          query: trimmed.slice(0, 240),
          limit: 4,
        });
        if (gen !== matchGeneration) return;
        duplicateMatch.value = res.duplicates[0] ?? null;
        if (!destinationPinned.value) {
          const topMatch = res.related.find(
            (item) => item.spaceId !== selectedDestination.value.spaceId,
          );
          suggestedDestination.value = topMatch
            ? {
                spaceId: topMatch.spaceId,
                spaceTitle: topMatch.spaceTitle,
                reasonTitle: topMatch.title,
              }
            : null;
        }
      } catch {
        // Non-blocking intelligence hint
      }
    }, MATCH_DEBOUNCE_MS);
  });

  onMounted(async () => {
    unlisteners.push(
      await listenQuickCaptureOpened((payload) => {
        void refreshOnOpen(payload.sourceApp);
      }),
    );
    unlisteners.push(
      await listenOsFileDrop(
        (hovering) => {
          dragHovering.value = hovering;
        },
        (paths) => {
          appendFilePaths(paths);
          focusInput();
        },
      ),
    );
    void refreshOnOpen(null);
  });

  onUnmounted(() => {
    if (matchTimer !== undefined) clearTimeout(matchTimer);
    clearAutoHideTimer();
    for (const unlisten of unlisteners) unlisten();
  });

  return {
    inputText,
    attachedImage,
    attachedFiles,
    sourceApp,
    destinations,
    selectedDestination,
    pickerOpen,
    dragHovering,
    saving,
    errorMessage,
    clipboardSnapshot,
    hasClipboardWhisper,
    duplicateMatch,
    suggestedDestination,
    receipt,
    parsedTags,
    detectedKind,
    canSubmit,
    insertClipboardContent,
    dismissClipboardWhisper,
    selectDestination,
    acceptSuggestion,
    removeAttachedImage,
    removeAttachedFile,
    browseFiles,
    handleImagePaste,
    submit,
    undoLastCapture,
    openInMainWindow,
    dismissPanel,
    pauseAutoHide: clearAutoHideTimer,
  };
}
