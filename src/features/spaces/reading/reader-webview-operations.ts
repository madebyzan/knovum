import { invokeCommand } from "../../../foundation/ipc/invoke-command";

export interface ReaderWebviewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function openReaderAssetPreview(spaceId: string, nodeId: string, bounds: ReaderWebviewBounds) {
  return invokeCommand<void>("plugin:spaces|open_reader_asset_preview", { spaceId, nodeId, bounds });
}

export function updateReaderWebviewBounds(bounds: ReaderWebviewBounds, visibility: "visible" | "hidden") {
  return invokeCommand<void>("plugin:spaces|update_reader_webview_bounds", {
    request: { bounds, visible: visibility === "visible" },
  });
}

export function closeReaderWebview() {
  return invokeCommand<void>("plugin:spaces|close_reader_webview");
}
