import { Channel } from "@tauri-apps/api/core";

import type { SpeechSignalReport } from "../../shared/contracts/generated/spaces/SpeechSignalReport";
import { invokeCommand } from "../ipc/invoke-command";

export function inspectSpeechSignal(
  request: { projectId: string; revisionId: string; jobId: string },
  progress: (milliseconds: number) => void,
) {
  return invokeCommand<SpeechSignalReport>("plugin:voices|inspect_speech_audio", {
    ...request,
    onProgress: new Channel<number>(progress),
  });
}
