import { computed, ref, shallowRef, watch, type DeepReadonly } from "vue";

import {
  defaultVoiceRevisionId,
  voiceSupportsDeliveryInstruction,
} from "../../../../foundation/voices/voice-options";
import type { SpeechProjectSnapshot } from "../../../../shared/contracts/generated/spaces/SpeechProjectSnapshot";
import type { VoiceLibraryRevision } from "../../../../shared/contracts/generated/spaces/VoiceLibraryRevision";
import { usePronunciationLexicon } from "../shared/use-pronunciation-lexicon";
import { useSpeechDraftChanges } from "../shared/use-speech-draft-changes";
import {
  audiobookDraftIsValid,
  audiobookSegments,
  importedAudiobookDraft,
  readAudiobookRevision,
  setAudiobookRoleVoice,
  type AudiobookRoleDraft,
  type ChapterDraft,
} from "./audiobook-draft";
import { nextAudiobookRoleKey, renamedAudiobookDraft } from "./audiobook-role-draft";
import type { ImportedAudiobookScript } from "./audiobook-script";
import { useAudiobookOutput } from "./use-audiobook-output";

export function useAudiobookDraft(
  project: () => DeepReadonly<SpeechProjectSnapshot>,
  voices: () => readonly VoiceLibraryRevision[],
) {
  const chapters = ref<ChapterDraft[]>([]);
  const roles = ref<AudiobookRoleDraft[]>([]);
  const output = useAudiobookOutput();
  const configurationError = shallowRef<string>();
  const lexicon = usePronunciationLexicon(() => project().revision);
  const snapshot = () =>
    JSON.stringify([
      chapters.value,
      roles.value,
      output.format.value,
      output.sampleRate.value,
      output.loudness.value,
      output.value(),
      lexicon.entries.value,
    ]);
  const { dirty, needsRevision, acceptRevision, initialize } = useSpeechDraftChanges(snapshot);

  watch(
    () => project().revision.id,
    () => hydrate(project()),
    { immediate: true },
  );

  function hydrate(projectSnapshot: DeepReadonly<SpeechProjectSnapshot>) {
    try {
      const loaded = readAudiobookRevision(projectSnapshot);
      output.load(loaded.config);
      roles.value = loaded.roles;
      chapters.value = loaded.chapters;
      configurationError.value = undefined;
    } catch (cause) {
      chapters.value = [];
      roles.value = [];
      configurationError.value = cause instanceof Error ? cause.message : String(cause);
    }
    acceptRevision();
  }

  watch(voices, () => initialize(assignDefaultRoleVoices));
  function assignDefaultRoleVoices() {
    const voiceId = defaultVoiceRevisionId(voices());
    if (voiceId)
      roles.value.filter((role) => !role.voiceRevisionId).forEach((role) => setRoleVoice(role, voiceId));
  }

  function addRole(name: string) {
    const key = nextAudiobookRoleKey(name, roles.value);
    roles.value.push({ id: crypto.randomUUID(), key, voiceRevisionId: defaultVoiceRevisionId(voices()) });
    configurationError.value = undefined;
  }
  function renameRole(role: AudiobookRoleDraft, key: string) {
    const renamed = renamedAudiobookDraft(roles.value, chapters.value, role.id, key);
    if (!renamed) return;
    roles.value = renamed.roles;
    chapters.value = renamed.chapters;
  }
  function removeRole(role: AudiobookRoleDraft) {
    if (usedRoleKeys.value.includes(role.key)) return;
    roles.value = roles.value.filter((candidate) => candidate.id !== role.id);
  }
  function addParagraph(chapter: ChapterDraft) {
    chapter.paragraphs.push({
      key: crypto.randomUUID(),
      text: "",
      speakerKey: roles.value[0]?.key ?? "",
      deliveryInstruction: "",
    });
  }
  function addChapter(title: string) {
    const chapter: ChapterDraft = { key: crypto.randomUUID(), title, paragraphs: [] };
    addParagraph(chapter);
    chapters.value.push(chapter);
    configurationError.value = undefined;
  }
  function importScript(script: ImportedAudiobookScript) {
    const imported = importedAudiobookDraft(script, roles.value, defaultVoiceRevisionId(voices()));
    roles.value = imported.roles;
    chapters.value = imported.chapters;
    configurationError.value = undefined;
  }
  function initializeFromScript(script: ImportedAudiobookScript) {
    initialize(() => importScript(script));
  }
  const usedRoleKeys = computed(() => [
    ...new Set(
      chapters.value.flatMap((chapter) => chapter.paragraphs.map((paragraph) => paragraph.speakerKey)),
    ),
  ]);
  const selectedVoiceRevisionIds = computed(() => roles.value.map((role) => role.voiceRevisionId));
  const valid = computed(
    () =>
      !configurationError.value &&
      audiobookDraftIsValid({
        roles: roles.value,
        chapters: chapters.value,
        voices: voices(),
      }) &&
      lexicon.isValid.value &&
      output.valid(),
  );

  function revisionInput() {
    return {
      sourceRevision: crypto.randomUUID(),
      pronunciationLexicon: lexicon.serializeLexicon(),
      outputConfig: {
        ...output.value(),
        chapters: chapters.value.map(({ key, title }) => ({ key, title: title.trim() })),
        roles: roles.value.map(({ key, voiceRevisionId }) => ({ key, voiceRevisionId })),
      },
      segments: audiobookSegments(chapters.value, roles.value, voices()),
    };
  }
  function roleVoiceRevisionId(speakerKey: string) {
    return roles.value.find((role) => role.key === speakerKey)?.voiceRevisionId ?? "";
  }
  function setRoleVoice(role: AudiobookRoleDraft, voiceRevisionId: string) {
    setAudiobookRoleVoice(role, voiceRevisionId, chapters.value, voices());
  }
  function setParagraphSpeaker(paragraph: ChapterDraft["paragraphs"][number], speakerKey: string) {
    paragraph.speakerKey = speakerKey;
    const voiceRevisionId = roleVoiceRevisionId(speakerKey);
    if (!voiceSupportsDeliveryInstruction(voices(), voiceRevisionId)) paragraph.deliveryInstruction = "";
  }
  function moveChapter(index: number, delta: number) {
    const destination = index + delta;
    if (destination < 0 || destination >= chapters.value.length) return;
    const [chapter] = chapters.value.splice(index, 1);
    if (chapter) chapters.value.splice(destination, 0, chapter);
  }
  function removeChapter(index: number) {
    chapters.value.splice(index, 1);
  }
  return {
    chapters,
    roles,
    output,
    lexicon,
    configurationError,
    dirty,
    needsRevision,
    valid,
    usedRoleKeys,
    selectedVoiceRevisionIds,
    addRole,
    renameRole,
    removeRole,
    addChapter,
    addParagraph,
    moveChapter,
    removeChapter,
    removeParagraph,
    importScript,
    initializeFromScript,
    roleVoiceRevisionId,
    setRoleVoice,
    setParagraphSpeaker,
    revisionInput,
  };
}

function removeParagraph(chapter: ChapterDraft, index: number) {
  chapter.paragraphs.splice(index, 1);
}
