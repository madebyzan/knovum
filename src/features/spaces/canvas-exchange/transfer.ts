import { open, save } from "@tauri-apps/plugin-dialog";
import { isString } from "es-toolkit";

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { CanvasExchangePort } from "./canvas-exchange-port";

const JSON_CANVAS_FILTER = [{ name: "JSON Canvas", extensions: ["canvas"] }];

export async function importJsonCanvasFile(exchange: CanvasExchangePort) {
  const sourcePath = await open({ multiple: false, directory: false, filters: JSON_CANVAS_FILTER });
  if (!isString(sourcePath)) return false;
  await exchange.importJsonCanvas(sourcePath);
  return true;
}

export async function exportJsonCanvasFile(exchange: CanvasExchangePort, title: string) {
  const exported = await exchange.exportJsonCanvas();
  const destinationPath = await save({
    defaultPath: `${canvasFileName(title)}.canvas`,
    filters: JSON_CANVAS_FILTER,
  });
  if (!destinationPath) return false;
  await invokeCommand("plugin:spaces|export_json_canvas_file", {
    request: { destinationPath, document: exported.document, resources: exported.resources },
  });
  return true;
}

export async function mirrorSpaceToFolder(exchange: CanvasExchangePort, spaceId: string) {
  const exported = await exchange.exportMirror();
  const directoryPath = await open({ directory: true, multiple: false, recursive: true });
  if (!isString(directoryPath)) return false;
  await invokeCommand("plugin:spaces|mirror_space_to_folder", {
    request: {
      directoryPath,
      spaceId,
      document: exported.document,
      resources: exported.resources,
      notes: exported.notes,
    },
  });
  return true;
}

function canvasFileName(title: string) {
  const name = title
    .trim()
    .replace(/[\\/:*?"<>|]/gu, "-")
    .replace(/\s+/gu, " ");
  if (!name) throw new Error("Space title cannot be used as a JSON Canvas file name");
  return name;
}
