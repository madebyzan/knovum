import { normalizeChord } from "./shortcut-chord";

/** The command facts a conflict check reads: identity, display title and default chord. */
export interface ShortcutConflictCommand {
  id: string;
  title: string;
  shortcut?: string | undefined;
}

export function findShortcutConflict(
  targetCommandId: string,
  chord: string,
  commands: readonly ShortcutConflictCommand[],
  customShortcuts: Readonly<Record<string, string>>,
): ShortcutConflictCommand | undefined {
  const normalizedTarget = normalizeChord(chord);
  if (!normalizedTarget) return undefined;

  for (const cmd of commands) {
    if (cmd.id === targetCommandId) continue;
    const effective = customShortcuts[cmd.id] ?? cmd.shortcut;
    if (!effective) continue;
    if (normalizeChord(effective) === normalizedTarget) {
      return cmd;
    }
  }
  return undefined;
}
