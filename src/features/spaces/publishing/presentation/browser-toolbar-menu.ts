import { popupContextMenu } from "../../../../foundation/desktop/context-menu/popup";

export const BROWSER_ZOOM_STEP = 0.1;

interface BrowserToolbarMenuOptions {
  readonly event: MouseEvent;
  readonly zoom: number;
  readonly deviceBarOpen: boolean;
  readonly t: (key: string) => string;
  readonly onFind: () => void;
  readonly onReload: () => void;
  readonly onPrint: () => void;
  readonly onZoomChange: (zoom: number) => void;
  readonly onToggleDeviceBar: () => void;
  readonly onOpenExternal: () => void;
  readonly onCopyUrl: () => void;
  readonly onClearData: () => void;
}

export function openBrowserToolbarMenu(options: BrowserToolbarMenuOptions): void {
  const { event, zoom, deviceBarOpen, t } = options;
  const rect = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect();
  const position = rect ? { x: Math.round(rect.left), y: Math.round(rect.bottom + 4) } : undefined;
  const zoomPercent = Math.round(zoom * 100);
  const stepZoom = (delta: number) => options.onZoomChange(Math.round((zoom + delta) * 100) / 100);
  void popupContextMenu(
    [
      [
        { text: t("spaces.publishing.browser.findInPage"), accelerator: "$mod+F", action: options.onFind },
        { text: t("spaces.publishing.browser.reload"), accelerator: "$mod+R", action: options.onReload },
        { text: t("spaces.publishing.browser.print"), action: options.onPrint },
      ],
      [
        {
          text: `${t("spaces.publishing.browser.zoom")} (${zoomPercent}%)`,
          items: [
            {
              text: `${t("spaces.publishing.browser.zoom")} +10%`,
              accelerator: "$mod+=",
              enabled: zoom < 2,
              action: () => stepZoom(BROWSER_ZOOM_STEP),
            },
            {
              text: `${t("spaces.publishing.browser.zoom")} -10%`,
              accelerator: "$mod+-",
              enabled: zoom > 0.5,
              action: () => stepZoom(-BROWSER_ZOOM_STEP),
            },
            {
              text: `${t("spaces.publishing.browser.zoomReset")} (100%)`,
              accelerator: "$mod+0",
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
