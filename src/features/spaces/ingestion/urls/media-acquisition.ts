import { logDesktopInfo } from "../../../../foundation/desktop/logger";
import { createAppError, decodeAppError } from "../../../../foundation/errors/app-error";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { i18n } from "../../../../foundation/i18n/instance";
import { useTaskStore } from "../../../../foundation/tasks/task-store";
import { formatBytes } from "../../../../shared/format/bytes";
import { cancelMediaImport, requestMediaImport } from "../../assets/media-import-ipc";
import type { ImportedMedia, MediaImportProgress } from "../../model/media/import";
import type { SpaceMediaPayload } from "../../model/nodes/capabilities";
import { nodeTaskSubject } from "../../structure/nodes/node-task-subject";

export type MediaSourceAcquisition =
  | { outcome: "imported"; payload: SpaceMediaPayload }
  | { outcome: "unsupported" };

/** The media node this acquisition belongs to, reserved by the canvas before it starts. */
export interface MediaAcquisitionSubject {
  jobId: string;
  nodeId: string;
  kind: "audio" | "video";
  title: string;
}

/**
 * Downloads what a link points at into the asset reserved for it. The work belongs to the node
 * the canvas already holds, so the Task Center can carry its progress and cancellation from the
 * first moment.
 */
export async function acquireMediaSource(
  url: string,
  subject: MediaAcquisitionSubject,
): Promise<MediaSourceAcquisition> {
  const tasks = useTaskStore();
  const { jobId } = subject;
  let loggedStage: MediaImportProgress["stage"] | undefined;
  tasks.restoreRunning(
    {
      id: jobId,
      title: i18n.global.t("spaces.media.import.title"),
      statusMessage: i18n.global.t("spaces.media.import.resolving"),
      startedAt: Date.now(),
    },
    () => cancelMediaImport(jobId),
  );
  tasks.describeSubject(jobId, nodeTaskSubject(subject.nodeId, subject.kind, subject.title));
  try {
    void logDesktopInfo("[spaces.url-capture] media acquisition started");
    const mediaAcquisition = await requestMediaImport({
      jobId,
      resourceTitle: i18n.global.t("spaces.media.import.preparing"),
      kind: subject.kind,
      url,
      onProgress: (progress) => {
        if (progress.stage !== loggedStage) {
          loggedStage = progress.stage;
          void logDesktopInfo(`[spaces.url-capture] media stage=${progress.stage}`);
        }
        updateProgress(jobId, progress);
      },
    });
    if (mediaAcquisition.outcome === "unsupported") {
      void logDesktopInfo("[spaces.url-capture] media source unsupported");
      tasks.dismiss(jobId);
      return mediaAcquisition;
    }
    tasks.succeed(jobId);
    void logDesktopInfo("[spaces.url-capture] media acquisition completed");
    return { outcome: "imported", payload: mediaPayloadFromImport(mediaAcquisition.media) };
  } catch (error) {
    if (decodeAppError(error)?.code === "media_acquisition_cancelled") {
      tasks.dismiss(jobId);
      throw createAppError("media_acquisition_cancelled", "Media acquisition cancelled");
    }
    tasks.fail(jobId, getErrorMessage(error));
    throw error;
  }
}

function mediaPayloadFromImport(imported: ImportedMedia): SpaceMediaPayload {
  const common = {
    title: imported.title,
    assetPath: imported.assetPath,
    fileName: imported.fileName,
    sizeBytes: imported.sizeBytes,
    modifiedAt: imported.modifiedAt,
    sourceRevision: imported.sourceRevision,
    origin: imported.origin,
    ...(imported.creator === null ? {} : { creator: imported.creator }),
    ...(imported.durationSeconds === null ? {} : { durationSeconds: imported.durationSeconds }),
    ...(imported.previewPath === null ? {} : { previewPath: imported.previewPath }),
  };
  if (imported.kind === "audio") return { kind: "audio", ...common };
  return {
    kind: "video",
    ...common,
    ...(imported.intrinsicWidth === null ? {} : { intrinsicWidth: imported.intrinsicWidth }),
    ...(imported.intrinsicHeight === null ? {} : { intrinsicHeight: imported.intrinsicHeight }),
  };
}

function updateProgress(taskId: string, progress: MediaImportProgress) {
  const tasks = useTaskStore();
  const statusMessage = i18n.global.t(`spaces.media.import.${progress.stage}`);
  const finalizingPercent = finalizingProgressPercent(progress);
  if (finalizingPercent !== null) {
    tasks.progress(taskId, finalizingPercent, statusMessage);
    return;
  }
  if (progress.stage !== "downloading" && progress.stage !== "preparing") {
    tasks.setStatusMessage(taskId, statusMessage);
    return;
  }
  const downloaded = formatBytes(progress.downloadedBytes);
  if (progress.totalBytes === null || progress.totalBytes === 0) {
    tasks.setStatusMessage(taskId, downloaded ? `${statusMessage} · ${downloaded}` : statusMessage);
    return;
  }
  const total = formatBytes(progress.totalBytes);
  tasks.progress(taskId, (progress.downloadedBytes / progress.totalBytes) * 100, `${downloaded} / ${total}`);
}

function finalizingProgressPercent(progress: MediaImportProgress): number | null {
  if (
    progress.stage !== "finalizing" ||
    progress.processedMs === null ||
    progress.durationMs === null ||
    progress.durationMs <= 0
  )
    return null;
  return Math.min(100, (progress.processedMs / progress.durationMs) * 100);
}
