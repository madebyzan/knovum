import { open, save } from "@tauri-apps/plugin-dialog";
import { isString } from "es-toolkit";
import { extname } from "pathe";

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { CanvasExchangePort } from "./canvas-exchange-port";
import { activeCanvasExchangePort } from "./canvas-exchange-session";

const JSON_CANVAS_FILTER = [{ name: "JSON Canvas", extensions: ["canvas"] }];

export async function importJsonCanvasFile(exchange: CanvasExchangePort) {
  const sourcePath = await open({ multiple: false, directory: false, filters: JSON_CANVAS_FILTER });
  if (!isString(sourcePath)) return false;
  await exchange.importJsonCanvas(sourcePath);
  return true;
}

export function isJsonCanvasPath(path: string) {
  return extname(path).toLowerCase() === ".canvas";
}

export async function importJsonCanvasPaths(paths: readonly string[]) {
  const errors: unknown[] = [];
  for (const path of paths) {
    try {
      const exchange = activeCanvasExchangePort.value;
      if (!exchange) throw new Error("Canvas exchange is not available");
      // oxlint-disable-next-line eslint/no-await-in-loop -- Each import commits against the edit revision the previous one produced.
      await exchange.importJsonCanvas(path);
    } catch (error) {
      errors.push(error);
    }
  }
  return errors;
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

function canvasFileName(title: string) {
  const name = title
    .trim()
    .replace(/[\\/:*?"<>|]/gu, "-")
    .replace(/\s+/gu, " ");
  if (!name) throw new Error("Space title cannot be used as a JSON Canvas file name");
  return name;
}
