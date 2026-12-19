import { deliveryInstructionIsValid } from "../../../../foundation/voices/voice-options";
import type { SpeechSegment } from "../../../../shared/contracts/generated/spaces/SpeechSegment";
import type { VideoTranslation } from "../../../../shared/contracts/generated/spaces/VideoTranslation";
import type { VoiceLibraryRevision } from "../../../../shared/contracts/generated/spaces/VoiceLibraryRevision";

export interface VideoLineDraft {
  key: string;
  text: string;
  speakerKey: string;
  voiceRevisionId: string;
  deliveryInstruction: string;
  startSeconds: string;
  endSeconds: string;
  sourceSegmentId?: string;
  sourceSegmentRevision?: number;
  sourceText?: string;
}

export function milliseconds(seconds: string) {
  return Math.round(Number(seconds) * 1000);
}

export function bindVideoSpeaker(
  lines: readonly VideoLineDraft[],
  options: {
    readonly speakerKey: string;
    readonly voiceRevisionId: string;
    readonly supportsDeliveryInstruction: boolean;
  },
) {
  const { speakerKey, voiceRevisionId, supportsDeliveryInstruction } = options;
  return lines.map((line) =>
    line.speakerKey.trim() === speakerKey
      ? {
          ...line,
          voiceRevisionId,
          deliveryInstruction: supportsDeliveryInstruction ? line.deliveryInstruction : "",
        }
      : line,
  );
}

export function videoLineIsValid(
  line: VideoLineDraft,
  voices: readonly VoiceLibraryRevision[],
  durationMs: number,
) {
  const start = milliseconds(line.startSeconds);
  const end = milliseconds(line.endSeconds);
  return Boolean(
    line.text.trim() &&
    voices.some((voice) => voice.revisionId === line.voiceRevisionId) &&
    deliveryInstructionIsValid(voices, line.voiceRevisionId, line.deliveryInstruction) &&
    line.startSeconds.trim() &&
    line.endSeconds.trim() &&
    validVideoWindow(start, end, durationMs),
  );
}

export function videoLineFromSegment(segment: SpeechSegment): VideoLineDraft {
  return {
    key: segment.id,
    text: segment.text,
    speakerKey: segment.speakerKey ?? "",
    voiceRevisionId: segment.voiceRevisionId,
    deliveryInstruction: segment.deliveryInstruction ?? "",
    startSeconds: String((segment.targetStartMs ?? 0) / 1000),
    endSeconds: String((segment.targetEndMs ?? 0) / 1000),
    ...(segment.sourceSegmentId === undefined ? {} : { sourceSegmentId: segment.sourceSegmentId }),
    ...(segment.sourceSegmentRevision === undefined
      ? {}
      : { sourceSegmentRevision: segment.sourceSegmentRevision }),
    ...(segment.sourceText === undefined ? {} : { sourceText: segment.sourceText }),
  };
}

function validVideoWindow(startMs: number, endMs: number, durationMs: number) {
  return (
    Number.isSafeInteger(startMs) &&
    Number.isSafeInteger(endMs) &&
    startMs >= 0 &&
    endMs > startMs &&
    endMs <= durationMs
  );
}

export function applyTranslation(
  lines: readonly VideoLineDraft[],
  translation: VideoTranslation,
): VideoLineDraft[] {
  const segmentBySourceSegmentId = new Map(
    translation.segments.map((segment) => [segment.sourceSegmentId, segment]),
  );
  if (segmentBySourceSegmentId.size !== lines.length) {
    throw new Error("Translation result does not match the current video script");
  }
  return lines.map((line) => {
    const sourceSegmentId = line.sourceSegmentId ?? line.key;
    const translated = segmentBySourceSegmentId.get(sourceSegmentId);
    if (!translated) throw new Error("Translation result does not match the current video script");
    return {
      ...line,
      text: translated.translatedText,
      sourceSegmentId,
      sourceSegmentRevision: translated.sourceSegmentRevision,
      sourceText: translated.sourceText,
    };
  });
}
