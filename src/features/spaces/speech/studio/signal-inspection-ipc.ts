import { createIpcChannel } from "../../../../foundation/ipc/channel";
import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { SpeechSignalReport } from "../../../../shared/contracts/generated/spaces/SpeechSignalReport";

export function inspectSpeechSignal(
  request: { projectId: string; revisionId: string; jobId: string },
  progress: (milliseconds: number) => void,
) {
  return invokeCommand<SpeechSignalReport>("plugin:voices|inspect_audio_signal", {
    ...request,
    onProgress: createIpcChannel<number>(progress),
  });
}
