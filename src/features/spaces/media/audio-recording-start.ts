import {
  cancelSpaceAudioRecording,
  startSpaceAudioRecording,
  type SpaceAudioRecordingSession,
} from "../session/media/audio-recording";
import { stopAudioCapture } from "./audio-permission";
import { cancelPendingAudioRecording, createAudioMediaRecorder } from "./media-recorder-operations";

export interface PreparedAudioRecording {
  stream: MediaStream;
  recorder: MediaRecorder;
  session: SpaceAudioRecordingSession;
}

export async function prepareAudioRecording(isCurrent: () => boolean, deviceId?: string) {
  let stream: MediaStream | undefined;
  let session: SpaceAudioRecordingSession | undefined;
  try {
    const audioConstraint: MediaTrackConstraints | boolean = deviceId
      ? { deviceId: { exact: deviceId } }
      : true;
    stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
    if (!isCurrent()) return stopAudioCapture(stream);
    const recorder = createAudioMediaRecorder(stream);
    session = await startSpaceAudioRecording(recorder.mimeType);
    if (!isCurrent()) return cancelPendingAudioRecording(stream, session);
    return { stream, recorder, session } satisfies PreparedAudioRecording;
  } catch (error) {
    if (stream) stopAudioCapture(stream);
    if (session) await cancelSpaceAudioRecording(session);
    throw error;
  }
}
