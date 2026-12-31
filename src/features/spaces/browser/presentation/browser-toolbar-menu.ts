import { popupContextMenu } from "../../../../foundation/desktop/context-menu/popup";
import type { SpaceBrowserUserAgent } from "../../../../shared/contracts/generated/spaces/SpaceBrowserUserAgent";
import {
  BROWSER_ZOOM_STEP,
  MAX_BROWSER_ZOOM,
  MIN_BROWSER_ZOOM,
  normalizeBrowserZoom,
} from "../browser-preferences";

interface BrowserToolbarMenuOptions {
  readonly event: MouseEvent;
  readonly zoom: number;
  readonly deviceBarOpen: boolean;
  readonly userAgent: SpaceBrowserUserAgent;
  readonly t: (key: string) => string;
  readonly onFind: () => void;
  readonly onReload: () => void;
  readonly onPrint: () => void;
  readonly onZoomChange: (zoom: number) => void;
  readonly onToggleDeviceBar: () => void;
  readonly onToggleUserAgent: () => void;
  readonly onOpenExternal: () => void;
  readonly onCopyUrl: () => void;
  readonly onClearData: () => void;
}

export function openBrowserToolbarMenu(options: BrowserToolbarMenuOptions): void {
  const { event, zoom, deviceBarOpen, userAgent, t } = options;
  const rect = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect();
  const position = rect ? { x: Math.round(rect.left), y: Math.round(rect.bottom + 4) } : undefined;
  const zoomPercent = Math.round(zoom * 100);
  const stepZoom = (delta: number) => options.onZoomChange(normalizeBrowserZoom(zoom + delta));
  void popupContextMenu(
    [
      [
        { text: t("spaces.browser.findInPage"), action: options.onFind },
        { text: t("spaces.browser.reload"), action: options.onReload },
        { text: t("spaces.browser.print"), action: options.onPrint },
      ],
      [
        {
          text: `${t("spaces.browser.zoom")} (${zoomPercent}%)`,
          items: [
            {
              text: `${t("spaces.browser.zoom")} +10%`,
              enabled: zoom < MAX_BROWSER_ZOOM,
              action: () => stepZoom(BROWSER_ZOOM_STEP),
            },
            {
              text: `${t("spaces.browser.zoom")} -10%`,
              enabled: zoom > MIN_BROWSER_ZOOM,
              action: () => stepZoom(-BROWSER_ZOOM_STEP),
            },
            {
              text: `${t("spaces.browser.zoomReset")} (100%)`,
              enabled: zoomPercent !== 100,
              action: () => options.onZoomChange(1),
            },
          ],
        },
        {
          text: t("spaces.browser.deviceToolbar"),
          checked: deviceBarOpen,
          action: options.onToggleDeviceBar,
        },
        {
          text: t("spaces.browser.mobileSite"),
          checked: userAgent === "mobile",
          action: options.onToggleUserAgent,
        },
      ],
      [
        { text: t("spaces.browser.openExternal"), action: options.onOpenExternal },
        { text: t("spaces.browser.copyUrl"), action: options.onCopyUrl },
        { text: t("spaces.browser.clearData"), action: options.onClearData },
      ],
    ],
    { position, scope: "EmbeddedBrowserToolbar" },
  );
}
