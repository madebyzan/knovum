import { createIpcChannel } from "../../../../foundation/ipc/channel";
import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { TaskTargetSelection } from "../../../../shared/contracts/generated/ai/TaskTargetSelection";
import type { MediaTranscriptionProgress } from "../../../../shared/contracts/generated/spaces/MediaTranscriptionProgress";
import { validateSpaceNodePayload } from "../../model/nodes/node-validation";

interface MediaInsightsInput {
  spaceId: string;
  nodeId: string;
  jobId: string;
  expectedRevision: string;
  target: TaskTargetSelection;
}

export async function generateMediaInsights(
  input: MediaInsightsInput,
  progress: (value: MediaTranscriptionProgress) => void,
) {
  const onProgress = createIpcChannel<MediaTranscriptionProgress>(progress);
  return validateSpaceNodePayload(
    await invokeCommand<Record<string, unknown>>("plugin:spaces|generate_media_insights", {
      ...input,
      onProgress,
    }),
  );
}
