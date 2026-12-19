import { isString } from "es-toolkit";
import { extname } from "pathe";

import { openDesktopFileDialog, saveDesktopFileDialog } from "../../../foundation/desktop/dialogs";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { CanvasExchangePort } from "./canvas-exchange-port";
import { activeCanvasExchangePort } from "./canvas-exchange-session";

const JSON_CANVAS_FILTER = [{ name: "JSON Canvas", extensions: ["canvas"] }];

export async function importJsonCanvasFile(exchange: CanvasExchangePort) {
  const sourcePath = await openDesktopFileDialog({
    multiple: false,
    directory: false,
    filters: JSON_CANVAS_FILTER,
  });
  if (!isString(sourcePath)) return false;
  await exchange.importJsonCanvas(sourcePath);
  return true;
}

export function isJsonCanvasPath(path: string) {
  return extname(path).toLowerCase() === ".canvas";
}

export async function importJsonCanvasPath(spaceId: string, path: string) {
  const exchange = activeCanvasExchangePort.value;
  if (exchange?.spaceId !== spaceId) throw new Error("JSON Canvas import target changed");
  return exchange.importJsonCanvas(path);
}

export async function exportJsonCanvasFile(exchange: CanvasExchangePort, title: string) {
  const exported = await exchange.exportJsonCanvas();
  const destinationPath = await saveDesktopFileDialog({
    defaultPath: `${canvasFileName(title)}.canvas`,
    filters: JSON_CANVAS_FILTER,
  });
  if (!destinationPath) return false;
  await invokeCommand("plugin:spaces|export_json_canvas_file", {
    request: { destinationPath, document: exported.document, resources: exported.resources },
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
