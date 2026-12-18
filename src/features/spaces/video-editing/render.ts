import { parse } from "pathe";
import { toast } from "vue-sonner";
import { z } from "zod";

import { logDesktopError } from "../../../foundation/desktop/logger";
import { decodeAppError } from "../../../foundation/errors/app-error";
import { formatErrorDiagnostic, getErrorMessage } from "../../../foundation/errors/error-format";
import { i18n } from "../../../foundation/i18n/instance";
import { createIpcChannel } from "../../../foundation/ipc/channel";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { useTaskStore } from "../../../foundation/tasks/task-store";
import type { CompletedDerivationOutput } from "../../../shared/contracts/generated/spaces/CompletedDerivationOutput";
import type { RenderVideoEditRequest } from "../../../shared/contracts/generated/spaces/RenderVideoEditRequest";
import type { VideoEditProgress } from "../../../shared/contracts/generated/spaces/VideoEditProgress";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceVideoPayload } from "../model/nodes/node-payload";
import { validateSpaceNodePayload } from "../model/nodes/node-validation";
import { useSpaceStore } from "../session/space-store";
import { nodeTaskSubject } from "../structure/nodes/node-task-subject";
import type { VideoEditProject } from "./project";

const videoEditProgressSchema: z.ZodType<VideoEditProgress> = z
  .object({ stage: z.string().min(1), progressPct: z.number().int().min(0).max(100) })
  .strict();

export async function renderVideoEdit(
  spaceId: string,
  source: SpaceCanvasNode<SpaceVideoPayload>,
  project: VideoEditProject,
) {
  const store = useSpaceStore();
  const tasks = useTaskStore();
  const sourceRevision = source.data.sourceRevision;
  if (!spaceId || !sourceRevision) throw new Error("Video source revision is unavailable");
  const assetPath = await invokeCommand<string>("plugin:spaces|allocate_video_edit_output_path");
  // A reserved output starts empty: what it keeps of its source is decided when it publishes.
  const pendingContent: SpaceVideoPayload = {
    kind: "video",
    title: editedName(source.data.title),
    fileName: editedName(source.data.fileName),
    assetPath,
    processingState: "processing",
  };
  const [pending] = await store.createPendingContentForSpace(spaceId, pendingContent);
  if (!pending) throw new Error("Could not create the edited video output");
  store.finalizePendingContent(spaceId, [pending], { reveal: false });
  const derivationId = crypto.randomUUID();
  const cancel = () => invokeCommand<void>("plugin:spaces|cancel_video_edit_render", { derivationId });
  const taskId = tasks.start(
    i18n.global.t("spaces.media.videoEditor.render.task"),
    source.data.title,
    cancel,
  );
  tasks.describeSubject(taskId, nodeTaskSubject(pending.id, "video", pendingContent.title));
  const progress = createIpcChannel<VideoEditProgress>((event) => {
    const { stage, progressPct: value } = videoEditProgressSchema.parse(event);
    tasks.progress(taskId, value, i18n.global.t(`spaces.media.videoEditor.render.stages.${stage}`));
  });
  try {
    const completed = await invokeCommand<CompletedDerivationOutput>("plugin:spaces|render_video_edit", {
      request: {
        id: derivationId,
        spaceId,
        sourceNodeId: source.id,
        outputNodeId: pending.id,
        sourceRevision,
        project,
      } satisfies RenderVideoEditRequest,
      onProgress: progress,
    });
    const videoPayload = validateCompletedVideoPayload(completed, pending.id);
    pending.data = videoPayload;
    store.applyNodeContentForSpace(spaceId, completed.nodeId, videoPayload);
    tasks.succeed(taskId);
    await refreshOriginSpace();
    toast.success(i18n.global.t("spaces.editor.tabs.rendered"), {
      action: {
        label: i18n.global.t("spaces.editor.tabs.viewResult"),
        onClick: () => {
          void store
            .openSpace(spaceId)
            .then(() => store.openSpaceCanvas())
            .then(() => store.requestReveal([completed.nodeId], "ensure-visible"))
            .catch((error: unknown) => toast.error(getErrorMessage(error)));
        },
      },
    });
  } catch (error) {
    if (decodeAppError(error)?.code === "video_edit_render_cancelled") tasks.dismiss(taskId);
    else {
      tasks.fail(taskId, getErrorMessage(error));
      toast.error(`${i18n.global.t("spaces.media.videoEditor.render.failed")}: ${getErrorMessage(error)}`);
    }
    await refreshOriginSpace();
  }

  async function refreshOriginSpace() {
    if (store.activeSpaceId !== spaceId) return;
    try {
      await store.refreshActiveSpace();
    } catch (error) {
      void logDesktopError(`Video edit Space refresh failed: ${formatErrorDiagnostic(error)}`);
    }
  }
}

function validateCompletedVideoPayload(completed: CompletedDerivationOutput, pendingNodeId: string) {
  if (completed.nodeId !== pendingNodeId) throw new Error("Video render returned a different output node");
  const payload = validateSpaceNodePayload(completed.data);
  if (payload.kind !== "video") throw new Error("Video render returned non-video content");
  return payload;
}

function editedName(value: string) {
  return `${parse(value).name}-edited.mp4`;
}
