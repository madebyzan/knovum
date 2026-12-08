import { useQuery } from "@tanstack/vue-query";

import { listPresetVoices } from "../../foundation/voices/voice-ipc";
import { VOICE_QUERY_KEYS } from "../../foundation/voices/voice-query-keys";

export function usePresetVoices() {
  return useQuery({
    queryKey: VOICE_QUERY_KEYS.presetCatalog,
    queryFn: listPresetVoices,
    staleTime: Infinity,
  });
}
