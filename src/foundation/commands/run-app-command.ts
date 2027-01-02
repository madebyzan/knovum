import { canRunAction, type ActionAvailability } from "../../shared/contracts/action-availability";
import type { AppCommand } from "../../shared/contracts/app-command";
import { isApplicationLeaveCancelled } from "../../shared/contracts/application-leave";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import { toast } from "../../shared/ui/toast";
import { logDesktopError, logDesktopInfo } from "../desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../errors/error-format";
import { listenEvent } from "../ipc/listen-event";
import { isApplicationTransitioning } from "../lifecycle/application-transition";

let registeredCommands: readonly AppCommand[] = [];

export function registerAppCommands(commands: readonly AppCommand[]): () => void {
  registeredCommands = commands;
  return () => {
    if (registeredCommands === commands) registeredCommands = [];
  };
}

export function appCommands(): readonly AppCommand[] {
  return registeredCommands;
}

export function getAppCommand(commandId: string): AppCommand | undefined {
  return registeredCommands.find((command) => command.id === commandId);
}

export function runAppCommandById(commandId: string): void {
  const command = getAppCommand(commandId);
  if (command) runAppCommand(command);
}

export function listenCommandRequests(): Promise<() => void> {
  return listenEvent(tauriEvents.commandsRun, (commandId) => runAppCommandById(commandId));
}

export function runAppCommand(command: AppCommand): void {
  if (isApplicationTransitioning()) return;
  if (!modalScopeAllows(command.id)) return;
  const availability = command.availability?.();
  if (availability && !canRunAction(availability)) {
    // A refusal the user asked for must leave evidence. Availability can be owned by state the user
    // cannot see — a held editing session, a suspended canvas — and a silent return makes that
    // indistinguishable from a broken command.
    void logDesktopInfo(`Command ${command.id} not dispatched: ${describeAvailability(availability)}`);
    return;
  }
  void Promise.resolve()
    .then(() => (isApplicationTransitioning() || !modalScopeAllows(command.id) ? undefined : command.run()))
    .catch((error) => {
      if (isApplicationLeaveCancelled(error)) return;
      void logDesktopError(`Command ${command.id} failed: ${formatErrorDiagnostic(error)}`);
      toast.error(getErrorMessage(error));
    });
}

function describeAvailability(availability: ActionAvailability): string {
  return availability.state === "blocked" ? `blocked (${availability.reason})` : availability.state;
}

function modalScopeAllows(commandId: string): boolean {
  const scopes = document.querySelectorAll<HTMLElement>("[data-app-command-scope][data-state='open']");
  const activeScope = scopes.item(scopes.length - 1);
  if (!activeScope) return true;
  // An editing intent only dispatches: the platform acts on what has focus inside the modal, and a
  // surface command it resolves to passes through this scope on its own.
  if (commandId.startsWith("editing.")) return true;
  const allowed = activeScope.dataset.appCommandScope?.split(" ").filter(Boolean) ?? [];
  return allowed.includes(commandId);
}
