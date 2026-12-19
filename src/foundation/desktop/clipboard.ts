import {
  hasFiles,
  hasImage,
  readFiles,
  readImageBinary,
  writeHtmlAndText,
  writeText,
} from "tauri-plugin-clipboard-api";

import { normalizeError } from "../errors/app-error";

async function runClipboard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (cause) {
    throw normalizeError(cause);
  }
}

export function hasDesktopClipboardFiles(): Promise<boolean> {
  return runClipboard(() => hasFiles());
}

export function readDesktopClipboardFiles(): Promise<string[]> {
  return runClipboard(() => readFiles());
}

export function hasDesktopClipboardImage(): Promise<boolean> {
  return runClipboard(() => hasImage());
}

export function readDesktopClipboardImageBinary(): Promise<Uint8Array> {
  return runClipboard(async () => (await readImageBinary("Uint8Array")) as Uint8Array);
}

export function writeDesktopClipboardText(text: string): Promise<void> {
  return runClipboard(() => writeText(text));
}

export function writeDesktopClipboardHtml(html: string, text: string): Promise<void> {
  return runClipboard(() => writeHtmlAndText(html, text));
}
