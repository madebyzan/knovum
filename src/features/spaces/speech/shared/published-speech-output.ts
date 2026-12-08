import type { DeepReadonly } from "vue";

import type { SpeechAudioOutput } from "../../../../shared/contracts/generated/spaces/SpeechAudioOutput";
import type { SpeechProjectRevision } from "../../../../shared/contracts/generated/spaces/SpeechProjectRevision";

export function publishedSpeechOutput(
  revision?: DeepReadonly<SpeechProjectRevision>,
): SpeechAudioOutput | undefined {
  if (
    !revision?.outputAssetPath ||
    !revision.outputSha256 ||
    revision.outputSampleRate === undefined ||
    revision.outputSampleCount === undefined
  )
    return undefined;
  return {
    path: revision.outputAssetPath,
    sha256: revision.outputSha256,
    sampleRate: revision.outputSampleRate,
    sampleCount: revision.outputSampleCount,
  };
}
