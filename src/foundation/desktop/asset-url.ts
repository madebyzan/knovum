import { convertFileSrc } from "@tauri-apps/api/core";

export function toDesktopAssetUrl(filePath: string): string {
  return convertFileSrc(filePath);
}
