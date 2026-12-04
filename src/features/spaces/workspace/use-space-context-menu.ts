import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import type { ContextMenuItem } from "../../../foundation/context-menu/popup";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { CanvasExchangePort } from "../canvas-exchange/canvas-exchange-port";
import { activeCanvasExchangePort as activePort } from "../canvas-exchange/canvas-exchange-session";
import { exportJsonCanvasFile, mirrorSpaceToFolder } from "../canvas-exchange/transfer";
import { useContextDock } from "../canvas/use-context-dock";
import type { Space } from "../model/space";
import { useSpacePackageTransfer } from "../package/use-space-package-transfer";
import { useSpaceStore } from "../session/space-store";
import { popupSpaceContextMenu, spaceMenuItem } from "./space-menu";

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

  async function activeExchange(space: Space, port: CanvasExchangePort | undefined) {
    await store.commitActiveSession();
    if (!port || store.activeSpaceId !== space.id || activePort.value !== port) {
      throw new Error("The Space selected for export is no longer active");
    }
    return port;
  }

  async function exportCanvas(space: Space, port: CanvasExchangePort | undefined) {
    const exchange = await activeExchange(space, port);
    return exportJsonCanvasFile(exchange, space.kind === "inbox" ? t("spaces.space.inbox") : space.title);
  }

  async function mirrorSpace(space: Space, port: CanvasExchangePort | undefined) {
    const exchange = await activeExchange(space, port);
    return mirrorSpaceToFolder(exchange, space.id);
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
            spaceMenuItem(
              t("spaces.importExport.mirror.export"),
              () => reportExchange(() => mirrorSpace(space, port), t("spaces.importExport.mirror.exported")),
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
