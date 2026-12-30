import type { CaptureOutcome } from "../../shared/contracts/generated/spaces/CaptureOutcome";
import type { QuickCaptureDestination } from "../../shared/contracts/generated/spaces/QuickCaptureDestination";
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

export const DEFAULT_CAPTURE_DESTINATION: SelectedDestination = {
  spaceId: null,
  spaceTitle: "Inbox",
  isInbox: true,
  sectionId: null,
  sectionTitle: null,
};

export function createInboxDestination(inbox: QuickCaptureDestination): SelectedDestination {
  return {
    spaceId: inbox.spaceId,
    spaceTitle: inbox.title,
    isInbox: true,
    sectionId: null,
    sectionTitle: null,
  };
}

export interface CaptureReceipt {
  readonly outcomes: readonly CaptureOutcome[];
  readonly primaryOutcome: CaptureOutcome;
  readonly destinationLabel: string;
  readonly undone: boolean;
}

interface QuickCaptureSubmissionInput {
  readonly inputText: string;
  readonly attachedImage: AttachedImageDraft | undefined;
  readonly attachedFiles: readonly AttachedFileDraft[];
  readonly destination: SelectedDestination;
  readonly sourceApp: string | null;
}

function formatDestinationLabel(destination: SelectedDestination): string {
  return destination.sectionTitle
    ? `${destination.spaceTitle} / ${destination.sectionTitle}`
    : destination.spaceTitle;
}

export async function executeQuickCaptureSubmission(
  input: QuickCaptureSubmissionInput,
): Promise<CaptureReceipt> {
  const { tags, cleanedText } = extractInlineTags(input.inputText);
  const spaceId = input.destination.isInbox ? null : input.destination.spaceId;
  const sectionId = input.destination.sectionId;
  const idempotencyKey = `qc-${crypto.randomUUID()}`;

  const attachmentTasks: Promise<CaptureOutcome>[] = input.attachedFiles.map((file, index) =>
    captureQuickFile({
      filePath: file.filePath,
      spaceId,
      sectionId,
      title: cleanedText || null,
      tags,
      idempotencyKey: `${idempotencyKey}-file-${index}`,
    }),
  );
  if (input.attachedImage) {
    attachmentTasks.push(
      captureQuickImageBytes({
        base64Data: input.attachedImage.base64Data,
        contentType: input.attachedImage.contentType,
        fileName: input.attachedImage.fileName,
        spaceId,
        sectionId,
        title: cleanedText || null,
        tags,
        idempotencyKey: `${idempotencyKey}-image`,
      }),
    );
  }

  let outcomes: CaptureOutcome[];
  if (attachmentTasks.length > 0) {
    outcomes = await Promise.all(attachmentTasks);
  } else {
    const content = buildCaptureContent(cleanedText || input.inputText.trim(), input.sourceApp ?? undefined);
    outcomes = [
      await captureQuickContent({
        spaceId,
        sectionId,
        title: null,
        tags,
        deduplicate: true,
        idempotencyKey,
        content,
      }),
    ];
  }

  return {
    outcomes,
    primaryOutcome: outcomes[outcomes.length - 1]!,
    destinationLabel: formatDestinationLabel(input.destination),
    undone: false,
  };
}

export function canUndoCaptureReceipt(receipt: CaptureReceipt): boolean {
  if (receipt.undone) return false;
  return receipt.outcomes.some((outcome) => outcome.editRevision !== null && !outcome.alreadyExists);
}

export async function undoQuickCaptureReceipt(receipt: CaptureReceipt): Promise<void> {
  const reversible = receipt.outcomes
    .filter((outcome) => outcome.editRevision !== null && !outcome.alreadyExists)
    .toReversed();
  await reversible.reduce<Promise<void>>(
    (chain, outcome) => chain.then(() => undoQuickCapture(outcome.spaceId, outcome.editRevision!)),
    Promise.resolve(),
  );
}
