import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { compact } from "es-toolkit";
import { computed } from "vue";

import type { VoiceLibraryRevision } from "../../shared/contracts/generated/spaces/VoiceLibraryRevision";
import { getErrorMessage } from "../errors/error-format";
import { createPresetVoice, listVoiceRevisions } from "./voice-ipc";
import { VOICE_QUERY_KEYS } from "./voice-query-keys";

export function useSpeechVoices() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: VOICE_QUERY_KEYS.revisions, queryFn: listVoiceRevisions });
  const creation = useMutation({
    mutationFn: createPresetVoice,
    onSuccess: async (voice) => {
      client.setQueryData<VoiceLibraryRevision[]>(VOICE_QUERY_KEYS.revisions, (current) => [
        voice,
        ...(current ?? []).filter(({ revisionId }) => revisionId !== voice.revisionId),
      ]);
      await client.invalidateQueries({ queryKey: VOICE_QUERY_KEYS.profiles });
    },
  });

  return {
    voices: computed(() => query.data.value ?? []),
    loading: query.isPending,
    creating: creation.isPending,
    errors: computed(() => compact([creation.error.value, query.error.value]).map(getErrorMessage)),
    addPreset: creation.mutate,
    addPresetAsync: creation.mutateAsync,
  };
}
