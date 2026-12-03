import { canvasDynamicLocaleKeyGroups } from "./dynamic-key-groups/canvas";
import { creationDynamicLocaleKeyGroups } from "./dynamic-key-groups/creation";
import { extensionDynamicLocaleKeyGroups } from "./dynamic-key-groups/extensions";
import { knowledgeDynamicLocaleKeyGroups } from "./dynamic-key-groups/knowledge";
import { mediaDynamicLocaleKeyGroups } from "./dynamic-key-groups/media";
import { settingsDynamicLocaleKeyGroups } from "./dynamic-key-groups/settings";
import { shellDynamicLocaleKeyGroups } from "./dynamic-key-groups/shell";
import { spaceDynamicLocaleKeyGroups } from "./dynamic-key-groups/spaces";
import { speechDynamicLocaleKeyGroups } from "./dynamic-key-groups/speech";

export const DYNAMIC_LOCALE_KEY_GROUPS = [
  ...extensionDynamicLocaleKeyGroups,
  ...settingsDynamicLocaleKeyGroups,
  ...shellDynamicLocaleKeyGroups,
  ...canvasDynamicLocaleKeyGroups,
  ...creationDynamicLocaleKeyGroups,
  ...knowledgeDynamicLocaleKeyGroups,
  ...mediaDynamicLocaleKeyGroups,
  ...speechDynamicLocaleKeyGroups,
  ...spaceDynamicLocaleKeyGroups,
] as const;
