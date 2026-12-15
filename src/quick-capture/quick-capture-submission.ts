import type { CaptureOutcome } from "../shared/contracts/generated/spaces/CaptureOutcome";
import {
  buildCaptureContent,
  extractInlineTags,
  type AttachedFileDraft,
  type AttachedImageDraft,
} from "./quick-capture-classifier";
import {
  captureQuickContent,
  captureQuickFile,
  captureQuickImageBytes,
  undoQuickCapture,
} from "./quick-capture-ipc";

export interface SelectedDestination {
  readonly spaceId: string | null;
  readonly spaceTitle: string;
  readonly isInbox: boolean;
  readonly sectionId: string | null;
  readonly sectionTitle: string | null;
}

export interface CaptureReceipt {
  readonly outcomes: readonly CaptureOutcome[];
  readonly primaryOutcome: CaptureOutcome;
  readonly destinationLabel: string;
  readonly undone: boolean;
}

export interface QuickCaptureSubmissionInput {
  readonly inputText: string;
  readonly attachedImage: AttachedImageDraft | undefined;
  readonly attachedFiles: readonly AttachedFileDraft[];
  readonly destination: SelectedDestination;
  readonly sourceApp: string | null;
}

export async function executeQuickCaptureSubmission(
  input: QuickCaptureSubmissionInput,
): Promise<CaptureReceipt> {
  const { tags, cleanedText } = extractInlineTags(input.inputText);
  const spaceId = input.destination.isInbox ? null : input.destination.spaceId;
  const sectionId = input.destination.sectionId;
  const idempotencyKey = `qc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const outcomes: CaptureOutcome[] = [];
  if (input.attachedFiles.length > 0) {
    for (const file of input.attachedFiles) {
      outcomes.push(
        await captureQuickFile({
          filePath: file.filePath,
          spaceId,
          sectionId,
          title: cleanedText || null,
          tags,
          idempotencyKey: `${idempotencyKey}-${file.fileName}`,
        }),
      );
    }
  } else if (input.attachedImage) {
    outcomes.push(
      await captureQuickImageBytes({
        base64Data: input.attachedImage.base64Data,
        contentType: input.attachedImage.contentType,
        fileName: input.attachedImage.fileName,
        spaceId,
        sectionId,
        title: cleanedText || null,
        tags,
        idempotencyKey,
      }),
    );
  } else {
    const content = buildCaptureContent(
      cleanedText || input.inputText.trim(),
      input.sourceApp ?? undefined,
    );
    outcomes.push(
      await captureQuickContent({
        spaceId,
        sectionId,
        tags,
        deduplicate: true,
        idempotencyKey,
        content,
      }),
    );
  }

  const primaryOutcome = outcomes[outcomes.length - 1]!;
  const destinationLabel = input.destination.sectionTitle
    ? `${input.destination.spaceTitle} / ${input.destination.sectionTitle}`
    : input.destination.spaceTitle;

  return {
    outcomes,
    primaryOutcome,
    destinationLabel,
    undone: false,
  };
}

export function canUndoCaptureReceipt(receipt: CaptureReceipt): boolean {
  if (receipt.undone) return false;
  return receipt.outcomes.some(
    (outcome) => outcome.editRevision !== null && !outcome.alreadyExists,
  );
}

export async function undoQuickCaptureReceipt(receipt: CaptureReceipt): Promise<void> {
  // Undo in reverse order so multi-file batch revisions unwind cleanly.
  for (let index = receipt.outcomes.length - 1; index >= 0; index -= 1) {
    const outcome = receipt.outcomes[index];
    if (!outcome || outcome.editRevision === null || outcome.alreadyExists) continue;
    await undoQuickCapture(outcome.spaceId, outcome.editRevision);
  }
}
