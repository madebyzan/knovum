import { onScopeDispose, ref } from "vue";

import { logDesktopError } from "../../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../../foundation/errors/error-format";
import {
  cancelSpaceAudioRecording,
  type SpaceAudioRecordingSession,
} from "../../session/media/audio-recording";
import { settleAudioRecording } from "./media-recorder";
import {
  classifyAudioCaptureProblem,
  requireAudioRecordingSpace,
  stopAudioCapture,
  type AudioCaptureProblem,
} from "./permission";
import type { AudioRecorderControllerOptions } from "./recorder-options";
import { completeAudioRecording } from "./recording-completion";
import { prepareAudioRecording, type PreparedAudioRecording } from "./recording-start";
import { createRecordingTimer } from "./recording-timer";
import { createAudioRecordingWriter } from "./recording-writer";
import { useAudioInputDevices } from "./use-input-devices";
import { useAudioLevelMeter } from "./use-level-meter";

export type AudioRecorderStatus = "idle" | "requesting_permission" | "recording" | "paused" | "saving";

export function useAudioRecorderController(options: AudioRecorderControllerOptions) {
  const status = ref<AudioRecorderStatus>("idle");
  const captureProblem = ref<AudioCaptureProblem>();
  const timer = createRecordingTimer();
  const devices = useAudioInputDevices();
  const meter = useAudioLevelMeter();
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let recorderSession: SpaceAudioRecordingSession | undefined;
  const recordingWriter = createAudioRecordingWriter();
  let generation = 0;
  let recordingSpaceId: string | undefined;

  async function start(deviceId = devices.selectedDeviceId.value || undefined) {
    if (status.value !== "idle") return;
    const availability = requireAudioRecordingSpace(options.spaceId.value);
    if ("problem" in availability) return void (captureProblem.value = availability.problem);
    const sessionGeneration = ++generation;
    status.value = "requesting_permission";
    captureProblem.value = undefined;
    await beginRecording(availability.spaceId, sessionGeneration, deviceId);
  }

  async function beginRecording(spaceId: string, sessionGeneration: number, deviceId?: string) {
    try {
      const prepared = await prepareAudioRecording(() => isCurrent(sessionGeneration, spaceId), deviceId);
      if (prepared) {
        activateRecording(prepared, spaceId, sessionGeneration);
        void devices.refresh().catch((error) => {
          if (sessionGeneration === generation) captureProblem.value = classifyAudioCaptureProblem(error);
        });
      }
    } catch (error) {
      if (sessionGeneration === generation) {
        cleanupMedia();
        captureProblem.value = classifyAudioCaptureProblem(error);
        await cancelRecorderSession().catch(reportFailure);
      }
    } finally {
      if (sessionGeneration === generation && status.value === "requesting_permission") status.value = "idle";
    }
  }

  async function stop() {
    const current = recorder;
    const spaceId = recordingSpaceId;
    const session = recorderSession;
    if (!current || current.state === "inactive" || !spaceId || !session || status.value === "saving") return;
    status.value = "saving";
    const sessionGeneration = generation;
    try {
      await completeAudioRecording({
        recorder: current,
        session,
        spaceId,
        settleWriter: recordingWriter.settle,
        writerFailure: recordingWriter.failure,
        isCurrent: () => isCurrent(sessionGeneration, spaceId),
        onSettled: () => sessionGeneration === generation && cleanupMedia(),
        onSessionFinished: () => recorderSession === session && (recorderSession = undefined),
        save: options.save,
        onSaved: () => (options.open.value = false),
        cancelSession: cancelRecorderSession,
        onError: (failure) => {
          if (sessionGeneration === generation) captureProblem.value = "saveFailed";
          reportFailure(failure);
        },
      });
    } finally {
      if (sessionGeneration === generation) status.value = "idle";
    }
  }

  function handleInterruption(sessionGeneration: number) {
    if (sessionGeneration !== generation || (status.value !== "recording" && status.value !== "paused")) {
      return;
    }
    cleanupMedia();
    captureProblem.value = "interrupted";
    void cancelRecorderSession().catch(reportFailure);
  }

  function activateRecording(input: PreparedAudioRecording, spaceId: string, sessionGeneration: number) {
    stream = input.stream;
    recordingSpaceId = spaceId;
    recorder = input.recorder;
    recorderSession = input.session;
    recordingWriter.reset();
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size && recorderSession) recordingWriter.append(recorderSession, event.data);
    });
    recorder.addEventListener("error", () => handleInterruption(sessionGeneration), { once: true });
    stream
      .getAudioTracks?.()
      .forEach((track) =>
        track.addEventListener?.("ended", () => handleInterruption(sessionGeneration), { once: true }),
      );
    meter.start(stream, () => status.value === "paused");
    recorder.start(4_000);
    status.value = "recording";
    timer.start();
  }

  function togglePause() {
    if (!recorder || recorder.state === "inactive") return;
    if (recorder.state === "recording") {
      timer.pause();
      recorder.pause();
    } else if (recorder.state === "paused") {
      timer.resume();
      recorder.resume();
    }
    status.value = recorder.state === "paused" ? "paused" : "recording";
    if (status.value === "paused") meter.clear();
  }

  async function switchDevice(deviceId: string) {
    devices.selectedDeviceId.value = deviceId;
    await invalidate();
    await start(deviceId || undefined);
  }

  async function invalidate() {
    generation += 1;
    const current = recorder;
    recordingSpaceId = undefined;
    const outcomes = await Promise.allSettled([settleAudioRecording(current, recordingWriter.settle)]);
    cleanupMedia();
    const cancelled = await Promise.allSettled([cancelRecorderSession()]);
    status.value = "idle";
    const reasons = [...outcomes, ...cancelled].flatMap((o) => (o.status === "rejected" ? [o.reason] : []));
    if (reasons.length) throw new AggregateError(reasons, "Audio recording cleanup failed");
  }

  const isCurrent = (sessionGeneration: number, spaceId: string) =>
    sessionGeneration === generation && options.open.value && options.spaceId.value === spaceId;

  function cleanupMedia() {
    timer.reset();
    meter.stop();
    if (stream) stopAudioCapture(stream);
    recorder = stream = undefined;
    if (status.value !== "saving") status.value = "idle";
  }

  async function cancelRecorderSession(session = recorderSession) {
    if (recorderSession === session) recorderSession = undefined;
    if (session) await cancelSpaceAudioRecording(session);
  }

  function reportFailure(error: unknown) {
    void logDesktopError(`Audio recording lifecycle failed: ${formatErrorDiagnostic(error)}`);
    options.failed();
  }

  onScopeDispose(() => void invalidate().catch(reportFailure));
  return {
    status,
    captureProblem,
    elapsedMs: timer.elapsedMs,
    elapsedLabel: timer.elapsedLabel,
    inputLevels: meter.levels,
    inputDevices: devices.inputDevices,
    selectedDeviceId: devices.selectedDeviceId,
    start,
    stop,
    togglePause,
    switchDevice,
    invalidate,
  };
}
