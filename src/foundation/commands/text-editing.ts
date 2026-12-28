import type { EditingCommand } from "../../shared/contracts/generated/core/EditingCommand";
import { isMac } from "../desktop/host-platform";
import { invokeCommand } from "../ipc/invoke-command";

export const EDITING_COMMANDS: readonly EditingCommand[] = [
  "undo",
  "redo",
  "cut",
  "copy",
  "paste",
  "select-all",
];

const EDITING_MENU_COMMAND_BY_ID: ReadonlyMap<string, EditingCommand> = new Map(
  EDITING_COMMANDS.map((command) => [`editing.${command}`, command]),
);

/** Resolves an application-menu command identifier (`editing.*`) to its canonical EditingCommand. */
export function resolveEditingMenuCommand(commandId: string): EditingCommand | undefined {
  return EDITING_MENU_COMMAND_BY_ID.get(commandId);
}

/**
 * The standard editing chords and the intent each one carries. They are the one set of keys whose
 * owner depends on what the user is editing, so only the editing responder chain may bind them.
 */
export const EDITING_CHORDS: Readonly<Record<string, EditingCommand>> = {
  "$mod+Z": "undo",
  "$mod+Shift+Z": "redo",
  "$mod+Y": "redo",
  "$mod+X": "cut",
  "$mod+C": "copy",
  "$mod+V": "paste",
  "$mod+A": "select-all",
};

const NATIVE_PASTE_DEDUP_MS = 180;

let nativePasteObserverInstalled = false;
let platformPasteInFlight = false;
let lastUnsolicitedPaste: { target: EventTarget | null; at: number } | undefined;
let lastAcceptedPaste: { target: EventTarget | null; text: string; at: number } | undefined;

function readClipboardPlainText(event: Event): string {
  const clipboard = (event as ClipboardEvent).clipboardData;
  if (!clipboard || typeof clipboard.getData !== "function") return "";
  return clipboard.getData("text/plain") ?? "";
}

function isDuplicateMacPaste(event: Event, text: string, now: number): boolean {
  if (!isMac() || !text || !lastAcceptedPaste) return false;
  return (
    lastAcceptedPaste.target === event.target &&
    lastAcceptedPaste.text === text &&
    now - lastAcceptedPaste.at < NATIVE_PASTE_DEDUP_MS
  );
}

function handleDocumentPasteCapture(event: Event): void {
  const now = performance.now();
  const text = readClipboardPlainText(event);
  if (isDuplicateMacPaste(event, text, now)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    lastAcceptedPaste = undefined;
    return;
  }
  if (text) {
    lastAcceptedPaste = { target: event.target, text, at: now };
  }
  if (!platformPasteInFlight) {
    lastUnsolicitedPaste = { target: event.target, at: now };
  }
}

function ensureNativePasteObserver(): void {
  if (nativePasteObserverInstalled || typeof document === "undefined") return;
  nativePasteObserverInstalled = true;
  document.addEventListener("paste", handleDocumentPasteCapture, { capture: true });
}

ensureNativePasteObserver();

/**
 * macOS resolves the editing chords through the Application Menu, so the WebView never receives
 * them; the platform acts only when AppKit sends the action to the first responder.
 */
export function editingChordsReachWebView(): boolean {
  return !isMac();
}

export function performApplicationMenuEditing(command: EditingCommand): void | Promise<void> {
  if (editingChordsReachWebView()) return;
  ensureNativePasteObserver();
  if (command === "paste" && lastUnsolicitedPaste) {
    const active = typeof document !== "undefined" ? document.activeElement : null;
    const elapsed = performance.now() - lastUnsolicitedPaste.at;
    if (elapsed < NATIVE_PASTE_DEDUP_MS && lastUnsolicitedPaste.target === active) {
      lastUnsolicitedPaste = undefined;
      return;
    }
  }
  if (command === "paste") {
    platformPasteInFlight = true;
    return invokeCommand<boolean>("plugin:desktop|execute_editing_action", { command })
      .then(() => undefined)
      .finally(() => {
        platformPasteInFlight = false;
      });
  }
  return invokeCommand<boolean>("plugin:desktop|execute_editing_action", { command }).then(() => undefined);
}
