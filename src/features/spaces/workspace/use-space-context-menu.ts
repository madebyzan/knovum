import { useI18n } from "vue-i18n";

import type { ContextMenuItem } from "../../../foundation/desktop/context-menu/popup";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { toast } from "../../../shared/ui/toast";
import type { CanvasExchangePort } from "../canvas-exchange/canvas-exchange-port";
import { activeCanvasExchangePort as activePort } from "../canvas-exchange/canvas-exchange-session";
import { exportJsonCanvasFile } from "../canvas-exchange/transfer";
import { useContextDock } from "../canvas/host/use-context-dock";
import type { Space } from "../model/space";
import { useSpacePackageTransfer } from "../package/use-space-package-transfer";
import { popupSpaceContextMenu, spaceMenuItem } from "../session/space-menu";
import { useSpaceStore } from "../session/space-store";

async function reportExchange(operation: () => Promise<boolean>, success: string) {
  try {
    if (await operation()) toast.success(success);
  } catch (error) {
    toast.error(getErrorMessage(error));
  }
}

export function useSpaceContextMenu() {
  const store = useSpaceStore();
  const dock = useContextDock();
  const packages = useSpacePackageTransfer();
  const { t } = useI18n();

  async function exportCanvas(space: Space, port: CanvasExchangePort | undefined) {
    await store.commitActiveSession();
    if (!port || store.activeSpaceId !== space.id || activePort.value !== port) {
      throw new Error("The Space selected for JSON Canvas export is no longer active");
    }
    return exportJsonCanvasFile(port, space.kind === "inbox" ? t("spaces.space.inbox") : space.title);
  }

  function groups(space: Space): readonly ContextMenuItem[][] {
    const spaceId = space.id;
    // Capture the port with its Space identity, never look up a different active canvas later.
    const port = store.activeSpaceId === spaceId ? activePort.value : undefined;
    return [
      [
        spaceMenuItem(t("spaces.knowledge.health.title"), async () => {
          await store.openSpace(spaceId);
          dock.openKnowledgeHealth();
        }),
      ],
      [
        {
          text: t("common.export"),
          items: [
            spaceMenuItem(t("spaces.importExport.space.export"), () => packages.exportPackage(space)),
            spaceMenuItem(
              t("spaces.importExport.jsonCanvas.export"),
              () =>
                reportExchange(() => exportCanvas(space, port), t("spaces.importExport.jsonCanvas.exported")),
              { enabled: Boolean(port) },
            ),
          ],
        },
      ],
    ];
  }

  function show(space: Space, preceding: readonly ContextMenuItem[][] = []) {
    return popupSpaceContextMenu([...preceding, ...groups(space)]);
  }

  return { groups, show };
}
