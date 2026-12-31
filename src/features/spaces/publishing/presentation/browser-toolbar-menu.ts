import { popupContextMenu } from "../../../../foundation/desktop/context-menu/popup";
import type { EmbeddedPublishBrowserUserAgent } from "../../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUserAgent";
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
  readonly userAgent: EmbeddedPublishBrowserUserAgent;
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
        { text: t("spaces.publishing.browser.findInPage"), action: options.onFind },
        { text: t("spaces.publishing.browser.reload"), action: options.onReload },
        { text: t("spaces.publishing.browser.print"), action: options.onPrint },
      ],
      [
        {
          text: `${t("spaces.publishing.browser.zoom")} (${zoomPercent}%)`,
          items: [
            {
              text: `${t("spaces.publishing.browser.zoom")} +10%`,
              enabled: zoom < MAX_BROWSER_ZOOM,
              action: () => stepZoom(BROWSER_ZOOM_STEP),
            },
            {
              text: `${t("spaces.publishing.browser.zoom")} -10%`,
              enabled: zoom > MIN_BROWSER_ZOOM,
              action: () => stepZoom(-BROWSER_ZOOM_STEP),
            },
            {
              text: `${t("spaces.publishing.browser.zoomReset")} (100%)`,
              enabled: zoomPercent !== 100,
              action: () => options.onZoomChange(1),
            },
          ],
        },
        {
          text: t("spaces.publishing.browser.deviceToolbar"),
          checked: deviceBarOpen,
          action: options.onToggleDeviceBar,
        },
        {
          text: t("spaces.publishing.browser.mobileSite"),
          checked: userAgent === "mobile",
          action: options.onToggleUserAgent,
        },
      ],
      [
        { text: t("spaces.publishing.browser.openExternal"), action: options.onOpenExternal },
        { text: t("spaces.publishing.browser.copyUrl"), action: options.onCopyUrl },
        { text: t("spaces.publishing.browser.clearData"), action: options.onClearData },
      ],
    ],
    { position, scope: "EmbeddedBrowserToolbar" },
  );
}
