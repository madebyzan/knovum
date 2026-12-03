import { extensionsExactKeyGroups } from "./dynamic-exact-key-groups/extensions";
import { mediaExactKeyGroups } from "./dynamic-exact-key-groups/media";
import { settingsAiExactKeyGroups } from "./dynamic-exact-key-groups/settings-ai";
import { settingsBackupExactKeyGroups } from "./dynamic-exact-key-groups/settings-backup";
import { speechExactKeyGroups } from "./dynamic-exact-key-groups/speech";

export const DYNAMIC_LOCALE_KEY_ENTRIES = [
  ...extensionsExactKeyGroups,
  ...settingsAiExactKeyGroups,
  ...settingsBackupExactKeyGroups,
  ...mediaExactKeyGroups,
  ...speechExactKeyGroups,
] as const;

export const DYNAMIC_LOCALE_KEYS = DYNAMIC_LOCALE_KEY_ENTRIES.flatMap(({ keys }) => [...keys]);
