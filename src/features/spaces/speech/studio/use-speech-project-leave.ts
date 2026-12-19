import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { isApplicationLeaveCancelled } from "../../../../shared/contracts/application-leave";
import {
  type UnsavedSessionPendingWrite,
  useUnsavedSessionParticipant,
} from "../../session/use-unsaved-session-participant";
import type { SpeechRevisionInput } from "./use-speech-project-revision";

export function useSpeechProjectLeave(
  saveRevision: (input: SpeechRevisionInput) => Promise<boolean>,
  openProject: (projectId: string) => Promise<void>,
  discardDraft: () => void,
  pendingRevisionSave: UnsavedSessionPendingWrite,
) {
  const { t } = useI18n();
  const dirty = shallowRef(false);
  const draft = shallowRef<SpeechRevisionInput>();
  const dialogTitle = computed(() =>
    draft.value ? t("spaces.speech.project.unsaved.title") : t("spaces.speech.project.incomplete.title"),
  );
  const dialogDescription = computed(() =>
    draft.value
      ? t("spaces.speech.project.unsaved.description")
      : t("spaces.speech.project.incomplete.description"),
  );
  const leave = useUnsavedSessionParticipant({
    dirty,
    pendingWrite: pendingRevisionSave,
    discard: () => {
      dirty.value = false;
      draft.value = undefined;
      discardDraft();
    },
    save: async () => (draft.value ? saveRevision(draft.value) : false),
  });
  async function selectProject(projectId: string) {
    try {
      await leave.requestLeave();
    } catch (error) {
      if (isApplicationLeaveCancelled(error)) return;
      throw error;
    }
    await openProject(projectId);
  }
  function updateDraft(value: boolean, input?: SpeechRevisionInput) {
    dirty.value = value;
    draft.value = input;
  }
  return { draft, dialogTitle, dialogDescription, leave, selectProject, updateDraft };
}
