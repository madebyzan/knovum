import { z } from "zod";

import { logDesktopError } from "../../../foundation/desktop/logger";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { PrepareVideoEditProxyRequest } from "../../../shared/contracts/generated/spaces/PrepareVideoEditProxyRequest";
import type { VideoEditMediaSource } from "../../../shared/contracts/generated/spaces/VideoEditMediaSource";

const proxyPathSchema = z.string().min(1);

/** A decodable stand-in for a source the WebView cannot decode; the path of its file. */
export async function prepareVideoEditProxy(source: VideoEditMediaSource, signal: AbortSignal) {
  signal.throwIfAborted();
  const id = crypto.randomUUID();
  const cancel = () => {
    void invokeCommand<void>("plugin:spaces|cancel_video_edit_proxy", { jobId: id }).catch((cause) =>
      logDesktopError(`Failed to cancel video editing preparation: ${getErrorMessage(cause)}`),
    );
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const path = await invokeCommand<string>("plugin:spaces|prepare_video_edit_proxy", {
      request: { id, source } satisfies PrepareVideoEditProxyRequest,
    });
    signal.throwIfAborted();
    return proxyPathSchema.parse(path);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
