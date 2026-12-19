import { useQuery } from "@tanstack/vue-query";
import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { saveDesktopFileDialog } from "../../../../foundation/desktop/dialogs";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { cancelSpeechGeneration } from "../../../../foundation/voices/voice-ipc";
import type { ExportVideoAudioTracksRequest } from "../../../../shared/contracts/generated/spaces/ExportVideoAudioTracksRequest";
import type { ExportVideoDubbingAssetRequest } from "../../../../shared/contracts/generated/spaces/ExportVideoDubbingAssetRequest";
import type { VideoDeliveryAsset } from "../../../../shared/contracts/generated/spaces/VideoDeliveryAsset";
import { exportFilter, safeExportFileName } from "../../assets/export/naming";
import {
  exportVideoAudioTracks,
  exportVideoDubbingAsset,
  listVideoAudioTracks,
  readDubbingSubtitles,
} from "./video-delivery-ipc";

export function useVideoAudioTracks(
  projectId: MaybeRefOrGetter<string>,
  revisionId: MaybeRefOrGetter<string>,
  generated: MaybeRefOrGetter<boolean>,
) {
  return useQuery({
    queryKey: computed(() => [
      "video-delivery-tracks",
      toValue(projectId),
      toValue(revisionId),
      toValue(generated),
    ]),
    queryFn: () => listVideoAudioTracks(toValue(projectId)),
  });
}

export function loadDubbingSubtitles(path: string) {
  return readDubbingSubtitles(path);
}

export function useVideoDelivery(project: () => { projectId: string; revisionId: string; title: string }) {
  const busy = shallowRef(false);
  const error = shallowRef<string>();
  const activeJobId = shallowRef<string>();
  let epoch = 0;
  async function cancel() {
    if (activeJobId.value) await cancelSpeechGeneration(activeJobId.value);
  }
  function reset() {
    epoch += 1;
    void cancel().catch((cause) => {
      error.value = getErrorMessage(cause);
    });
  }
  watch(() => project().revisionId, reset);
  onScopeDispose(reset);
  async function exportFile(
    extension: string,
    suffix: string,
    operation: (jobId: string, destinationPath: string) => Promise<void>,
  ) {
    if (busy.value) return;
    busy.value = true;
    const version = epoch;
    const job = crypto.randomUUID();
    error.value = undefined;
    try {
      const destinationPath = await saveDesktopFileDialog({
        defaultPath: `${safeExportFileName(project().title)}-${suffix}.${extension}`,
        filters: [exportFilter(extension)],
      });
      if (!destinationPath || epoch !== version) return;
      activeJobId.value = job;
      await operation(job, destinationPath);
    } catch (cause) {
      if (epoch === version) error.value = getErrorMessage(cause);
    } finally {
      if (activeJobId.value === job) activeJobId.value = undefined;
      busy.value = false;
    }
  }
  function exportAsset(asset: VideoDeliveryAsset) {
    const owner = project();
    return exportFile(asset === "srt" || asset === "vtt" ? asset : "wav", asset, (jobId, destinationPath) => {
      const request: ExportVideoDubbingAssetRequest = {
        projectId: owner.projectId,
        revisionId: owner.revisionId,
        jobId,
        destinationPath,
        asset,
      };
      return exportVideoDubbingAsset(request);
    });
  }
  function exportTracks(revisionIds: string[], retainOriginalTrack: boolean) {
    const projectId = project().projectId;
    return exportFile("mp4", "tracks", (jobId, destinationPath) => {
      const request: ExportVideoAudioTracksRequest = {
        projectId,
        revisionIds,
        retainOriginalTrack,
        jobId,
        destinationPath,
      };
      return exportVideoAudioTracks(request);
    });
  }
  return { busy, error, cancel, exportAsset, exportTracks };
}
