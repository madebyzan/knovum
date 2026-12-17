import {
  hasFiles,
  hasImage,
  readFiles,
  readImageBinary,
  writeHtmlAndText,
  writeText,
} from "tauri-plugin-clipboard-api";

export function hasDesktopClipboardFiles(): Promise<boolean> {
  return hasFiles();
}

export function readDesktopClipboardFiles(): Promise<string[]> {
  return readFiles();
}

export function hasDesktopClipboardImage(): Promise<boolean> {
  return hasImage();
}

export async function readDesktopClipboardImageBinary(): Promise<Uint8Array> {
  return (await readImageBinary("Uint8Array")) as Uint8Array;
}

export function writeDesktopClipboardText(text: string): Promise<void> {
  return writeText(text);
}

export function writeDesktopClipboardHtmlAndText(html: string, text: string): Promise<void> {
  return writeHtmlAndText(html, text);
}
