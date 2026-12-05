import { ref } from "vue";

import type {
  SpaceMediaPlaybackState,
  SpaceMediaSeekRequest,
  SpaceMediaToggleRequest,
} from "../../../../foundation/media/playback";
import type { SpaceMediaAnalysisPreview } from "../../model/media/analysis-preview";
import type { SpaceAudioRecordingTarget } from "./audio-recording-actions";

export function createSpaceMediaState() {
  return {
    audioRecordingTarget: ref<SpaceAudioRecordingTarget>(),
    mediaAnalysisIds: ref<string[]>([]),
    mediaAnalysisPreviews: ref<Record<string, SpaceMediaAnalysisPreview>>({}),
    mediaSeekRequest: ref<SpaceMediaSeekRequest>(),
    mediaToggleRequest: ref<SpaceMediaToggleRequest>(),
    mediaPlayback: ref<{ id: string; state: SpaceMediaPlaybackState }>(),
  };
}
