import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import {
  importSpaceFromPicker,
  type SpaceImportPlacement,
  type SpacePickerImportOptions,
} from "./import-flow";

/** Importing a file the person picks, with the progress and failure every entry point shows. */
export function usePickerImport(options: SpacePickerImportOptions = {}) {
  const { t } = useI18n();
  return async function importFromPicker(placement?: SpaceImportPlacement): Promise<SpaceCanvasNode[]> {
    try {
      return await importSpaceFromPicker(
        {
          title: t("spaces.importExport.progress.resource"),
          preparing: t("spaces.importExport.progress.preparing"),
        },
        placement,
        options,
      );
    } catch (error) {
      toast.error(t("spaces.importExport.import.failed"), { description: getErrorMessage(error) });
      return [];
    }
  };
}
