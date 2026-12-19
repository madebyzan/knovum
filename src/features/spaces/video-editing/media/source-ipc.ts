import { createIpcChannel } from "../../../../foundation/ipc/channel";
import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { ReadVideoEditAudioRequest } from "../../../../shared/contracts/generated/spaces/ReadVideoEditAudioRequest";
import type { StreamVideoEditWaveformRequest } from "../../../../shared/contracts/generated/spaces/StreamVideoEditWaveformRequest";
import type { VideoEditMediaSource } from "../../../../shared/contracts/generated/spaces/VideoEditMediaSource";
import type { VideoEditWaveformChunk } from "../../../../shared/contracts/generated/spaces/VideoEditWaveformChunk";
import type { StrictOmit } from "../../../../shared/contracts/strict-omit";
import type { VideoAsset } from "../project";

/** The ready revision of an asset, as every Rust read of its media names it. */
export function mediaSourceOf(spaceId: string, asset: VideoAsset): VideoEditMediaSource {
  return { spaceId, sourceNodeId: asset.nodeId, sourceRevision: asset.sourceRevision };
}

/** Interleaved stereo `f32le` samples of `[fromMs, fromMs + lengthMs)` of the source's audio. */
export function readSourceAudio(
  source: VideoEditMediaSource,
  range: StrictOmit<ReadVideoEditAudioRequest, "source">,
): Promise<ArrayBuffer> {
  return invokeCommand<ArrayBuffer>("plugin:spaces|read_video_edit_audio", {
    request: { source, ...range } satisfies ReadVideoEditAudioRequest,
  });
}

/** Resolves once every peak of the source has been delivered to `onChunk`. */
export function streamSourceWaveform(
  source: VideoEditMediaSource,
  onChunk: (chunk: VideoEditWaveformChunk) => void,
): Promise<void> {
  return invokeCommand<void>("plugin:spaces|read_video_edit_waveform_stream", {
    request: { source } satisfies StreamVideoEditWaveformRequest,
    onPeaks: createIpcChannel<VideoEditWaveformChunk>(onChunk),
  });
}
