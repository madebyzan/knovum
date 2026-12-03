import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { AppCommand } from "../../../shared/contracts/app-command";
import { useSpaceStore } from "../session/space-store";

/** Searching every Space is a workbench action: it never depends on the surface that is showing. */
export function useGlobalFindCommand() {
  const store = useSpaceStore();
  const { t } = useI18n();

  return computed<readonly AppCommand[]>(() => [
    {
      id: "spaces.find-all",
      title: t("spaces.search.allSpaces.title"),
      shortcut: "$mod+Shift+F",
      category: "navigation",
      run: () => {
        store.globalFindOpen = true;
      },
    },
  ]);
}
