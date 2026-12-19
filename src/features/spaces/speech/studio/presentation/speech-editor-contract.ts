import type { SaveSpeechProjectRevisionRequest } from "../../../../../shared/contracts/generated/spaces/SaveSpeechProjectRevisionRequest";
import type { StrictOmit } from "../../../../../shared/contracts/strict-omit";

/** The revision content an editor has staged, without the identity its parent owns. */
export type SpeechDraftRevisionInput = StrictOmit<
  SaveSpeechProjectRevisionRequest,
  "projectId" | "expectedRevision"
>;

/** Events every Speech editor emits: audition one line, and report the staged draft upward. */
export interface SpeechEditorEmits {
  preview: [
    text: string,
    voiceRevisionId: string,
    pronunciationLexicon: Record<string, string>,
    deliveryInstruction?: string,
  ];
  draftState: [value: boolean, input?: SpeechDraftRevisionInput];
}

/** Added by editors whose audition can outlive the click that started it. */
export interface SpeechEditorBusyEmits {
  busy: [value: boolean];
}
