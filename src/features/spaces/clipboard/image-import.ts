import {
  hasDesktopClipboardImage,
  readDesktopClipboardImageBinary,
} from "../../../foundation/desktop/clipboard";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { PreparedAsset as ImportedSpaceAsset } from "../../../shared/contracts/generated/spaces/PreparedAsset";

const MAX_PNG_BYTES = 16 * 1024 * 1024;

interface PersistedClipboardImage {
  path: string;
  sourceRevision: string;
}

// An empty or file-only clipboard is a normal paste outcome, so "nothing to import" is reported as
// `undefined` rather than thrown; only a real import failure raises.
export async function importSpaceClipboardImage(name: string): Promise<ImportedSpaceAsset | undefined> {
  if (!(await hasDesktopClipboardImage())) return undefined;
  const bytes = await readDesktopClipboardImageBinary();
  if (!bytes.byteLength) return undefined;
  if (bytes.byteLength > MAX_PNG_BYTES) throw new Error("Clipboard image exceeds the 16 MiB asset limit");
  const persisted = await invokeCommand<PersistedClipboardImage>("plugin:spaces|save_clipboard_image", {
    bytes: Array.from(bytes),
  });
  return { kind: "image", name, path: persisted.path, sourceRevision: persisted.sourceRevision };
}
