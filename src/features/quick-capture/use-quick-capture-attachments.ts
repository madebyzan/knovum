import { computed, shallowRef, type ShallowRef } from "vue";

import type { SpaceClipboardContent } from "../../shared/contracts/generated/spaces/SpaceClipboardContent";
import {
  fileNameFromPath,
  type AttachedFileDraft,
  type AttachedImageDraft,
} from "./quick-capture-classifier";
import { pickLocalFiles, readClipboardSnapshot } from "./quick-capture-ipc";

function clipboardSignature(snapshot: SpaceClipboardContent): string {
  return `${snapshot.text ?? ""}|${snapshot.imageWidth ?? 0}x${snapshot.imageHeight ?? 0}|${snapshot.files.join(",")}`;
}

function buildClipboardImageDraft(snapshot: SpaceClipboardContent): AttachedImageDraft | undefined {
  if (!snapshot.imageDataUrl) return undefined;
  const draft: AttachedImageDraft = {
    base64Data: snapshot.imageDataUrl,
    contentType: "image/png",
    fileName: `clipboard-${Date.now()}.png`,
  };
  if (typeof snapshot.imageWidth === "number") draft.width = snapshot.imageWidth;
  if (typeof snapshot.imageHeight === "number") draft.height = snapshot.imageHeight;
  return draft;
}

export function useQuickCaptureAttachments(options: {
  inputText: ShallowRef<string>;
  focusInput: () => void;
}) {
  const attachedImage = shallowRef<AttachedImageDraft | undefined>(undefined);
  const attachedFiles = shallowRef<AttachedFileDraft[]>([]);
  const clipboardSnapshot = shallowRef<SpaceClipboardContent | null>(null);
  const clipboardDismissed = shallowRef(false);

  let lastClipboardSignature = "";

  const hasComposerContent = computed(
    () =>
      options.inputText.value.trim().length > 0 ||
      attachedImage.value !== undefined ||
      attachedFiles.value.length > 0,
  );

  const hasClipboardWhisper = computed(() => {
    const snap = clipboardSnapshot.value;
    if (clipboardDismissed.value || !snap || hasComposerContent.value) return false;
    return Boolean(snap.text?.trim() || snap.imageDataUrl || snap.files.length > 0);
  });

  function appendFilePaths(paths: readonly string[]) {
    if (paths.length === 0) return;
    const existing = new Set(attachedFiles.value.map((file) => file.filePath));
    const added = paths
      .filter((filePath) => !existing.has(filePath))
      .map((filePath) => ({ filePath, fileName: fileNameFromPath(filePath) }));
    if (added.length > 0) {
      attachedFiles.value = [...attachedFiles.value, ...added];
    }
  }

  async function refreshClipboard() {
    const snapshot = await readClipboardSnapshot();
    const signature = clipboardSignature(snapshot);
    if (signature !== lastClipboardSignature) {
      lastClipboardSignature = signature;
      clipboardDismissed.value = false;
    }
    clipboardSnapshot.value = snapshot;
  }

  function insertClipboardContent() {
    const snap = clipboardSnapshot.value;
    if (!snap) return;
    if (snap.files.length > 0) {
      appendFilePaths(snap.files);
    } else if (snap.imageDataUrl) {
      attachedImage.value = buildClipboardImageDraft(snap);
    } else if (snap.text?.trim()) {
      const current = options.inputText.value.trim();
      options.inputText.value = current ? `${current}\n${snap.text.trim()}` : snap.text.trim();
    }
    clipboardDismissed.value = true;
    options.focusInput();
  }

  async function browseFiles() {
    const paths = await pickLocalFiles();
    appendFilePaths(paths);
    if (paths.length > 0) options.focusInput();
  }

  function handleImagePaste(file: File) {
    const reader = new FileReader();
    reader.addEventListener(
      "load",
      () => {
        if (typeof reader.result !== "string") return;
        attachedImage.value = {
          base64Data: reader.result,
          contentType: file.type || "image/png",
          fileName: file.name || `pasted-${Date.now()}.png`,
        };
      },
      { once: true },
    );
    reader.readAsDataURL(file);
  }

  function clearAttachments() {
    attachedImage.value = undefined;
    attachedFiles.value = [];
  }

  return {
    attachedImage,
    attachedFiles,
    clipboardSnapshot,
    hasComposerContent,
    hasClipboardWhisper,
    refreshClipboard,
    insertClipboardContent,
    dismissClipboardWhisper: () => {
      clipboardDismissed.value = true;
      options.focusInput();
    },
    removeAttachedImage: () => {
      attachedImage.value = undefined;
      options.focusInput();
    },
    removeAttachedFile: (filePath: string) => {
      attachedFiles.value = attachedFiles.value.filter((item) => item.filePath !== filePath);
      options.focusInput();
    },
    browseFiles,
    handleImagePaste,
    clearAttachments,
  };
}
