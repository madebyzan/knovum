import { loadGatewayConfig } from "../gateway/client";
import { captureBinaryImageToGateway, captureToGateway } from "../gateway/knowledge-api";
import { extractTabSnapshot } from "./page-extractor";
import { readLastClipSpaceId } from "./preferences";

const MENU_SAVE_PAGE = "knovum-save-page";
const MENU_SAVE_SELECTION = "knovum-save-selection";
const MENU_SAVE_IMAGE = "knovum-save-image";

const badgeTimers = new Map<number | "global", ReturnType<typeof setTimeout>>();
let menuListenerInstalled = false;
let menuSyncChain: Promise<void> = Promise.resolve();

async function flashBadge(tabId: number | undefined, ok: boolean): Promise<void> {
  const key = typeof tabId === "number" ? tabId : "global";
  const prev = badgeTimers.get(key);
  if (prev) clearTimeout(prev);

  const target = typeof tabId === "number" ? { tabId } : {};
  await Promise.resolve(
    chrome.action.setBadgeBackgroundColor({ ...target, color: ok ? "#16a34a" : "#dc2626" }),
  ).catch(() => undefined);
  await Promise.resolve(chrome.action.setBadgeText({ ...target, text: ok ? "✓" : "!" })).catch(
    () => undefined,
  );

  const timer = setTimeout(() => {
    badgeTimers.delete(key);
    void Promise.resolve(chrome.action.setBadgeText({ ...target, text: "" })).catch(() => undefined);
  }, 2_400);
  badgeTimers.set(key, timer);
}

function fileNameFromUrl(rawUrl: string): string | undefined {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    const segments = parsed.pathname.split("/");
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const seg = segments[i];
      if (seg) return decodeURIComponent(seg).slice(0, 120);
    }
    return undefined;
  } catch {
    return undefined;
  }
}

type GatewayConfig = NonNullable<Awaited<ReturnType<typeof loadGatewayConfig>>>;

interface MenuClickContext {
  readonly spaceId: string | undefined;
  readonly pageUrl: string;
  readonly pageTitle: string;
  readonly tabId: number | undefined;
  readonly favIconUrl: string | undefined;
}

async function saveSelectionFromMenu(
  config: GatewayConfig,
  ctx: MenuClickContext,
  selectionText: string,
): Promise<boolean> {
  const res = await captureToGateway(config, {
    kind: "selection",
    spaceId: ctx.spaceId,
    title: ctx.pageTitle || undefined,
    text: selectionText,
    sourceUrl: ctx.pageUrl || undefined,
    sourceTitle: ctx.pageTitle || undefined,
  });
  return res.ok;
}

async function tryFetchImageBlob(imageUrl: string): Promise<Blob | null> {
  try {
    const res = await fetch(imageUrl, { credentials: "include", signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/") || blob.size === 0 || blob.size > 16 * 1024 * 1024) {
      return null;
    }
    return blob;
  } catch {
    return null;
  }
}

async function saveImageFromMenu(
  config: GatewayConfig,
  ctx: MenuClickContext,
  imageUrl: string,
): Promise<boolean> {
  const fileName = fileNameFromUrl(imageUrl);
  const title = fileName || ctx.pageTitle || undefined;
  const blob = await tryFetchImageBlob(imageUrl);
  if (blob) {
    const binaryRes = await captureBinaryImageToGateway(config, blob, {
      spaceId: ctx.spaceId,
      title,
      fileName,
    });
    if (binaryRes.ok) return true;
  }
  const res = await captureToGateway(config, {
    kind: "image",
    spaceId: ctx.spaceId,
    title,
    imageUrl,
    fileName,
  });
  return res.ok;
}

function nonEmpty(value: string | null | undefined): string | undefined {
  return value && value.length > 0 ? value : undefined;
}

async function savePageFromMenu(config: GatewayConfig, ctx: MenuClickContext): Promise<boolean> {
  const snap =
    typeof ctx.tabId === "number"
      ? await extractTabSnapshot(ctx.tabId, ctx.pageUrl, ctx.pageTitle, ctx.favIconUrl)
      : null;
  const title = nonEmpty(snap?.title) ?? nonEmpty(ctx.pageTitle);
  const res = await captureToGateway(config, {
    kind: "webpage",
    spaceId: ctx.spaceId,
    url: ctx.pageUrl,
    canonicalUrl: nonEmpty(snap?.canonicalUrl),
    title,
    pageTitle: title,
    description: nonEmpty(snap?.description),
    contentPreview: nonEmpty(snap?.contentPreview),
    sections: snap?.sections,
  });
  return res.ok;
}

function buildMenuContext(
  info: { pageUrl?: string },
  tab: { id?: number; url?: string; title?: string; favIconUrl?: string } | undefined,
  spaceId: string | undefined,
): MenuClickContext {
  return {
    spaceId,
    pageUrl: tab?.url ?? info.pageUrl ?? "",
    pageTitle: (tab?.title ?? "").trim(),
    tabId: tab?.id,
    favIconUrl: tab?.favIconUrl,
  };
}

async function dispatchContextCapture(
  config: GatewayConfig,
  info: { menuItemId: string | number; selectionText?: string; srcUrl?: string },
  ctx: MenuClickContext,
): Promise<boolean | null> {
  const selected = info.selectionText?.trim();
  if (info.menuItemId === MENU_SAVE_SELECTION && selected) {
    return saveSelectionFromMenu(config, ctx, selected);
  }
  if (info.menuItemId === MENU_SAVE_IMAGE && info.srcUrl) {
    return saveImageFromMenu(config, ctx, info.srcUrl);
  }
  if (info.menuItemId === MENU_SAVE_PAGE && ctx.pageUrl.startsWith("http")) {
    return savePageFromMenu(config, ctx);
  }
  return null;
}

async function handleContextMenuClick(
  info: { menuItemId: string | number; selectionText?: string; srcUrl?: string; pageUrl?: string },
  tab?: { id?: number; url?: string; title?: string; favIconUrl?: string },
): Promise<void> {
  const config = await loadGatewayConfig();
  if (!config) {
    await flashBadge(tab?.id, false);
    return;
  }
  const ctx = buildMenuContext(info, tab, await readLastClipSpaceId());
  const ok = await dispatchContextCapture(config, info, ctx);
  if (ok !== null) await flashBadge(ctx.tabId, ok);
}

function recreateContextMenus(): Promise<void> {
  return new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: MENU_SAVE_PAGE,
        title: "Save page to Knovum",
        contexts: ["page"],
        documentUrlPatterns: ["http://*/*", "https://*/*"],
      });
      chrome.contextMenus.create({
        id: MENU_SAVE_SELECTION,
        title: "Save highlight to Knovum",
        contexts: ["selection"],
      });
      chrome.contextMenus.create({
        id: MENU_SAVE_IMAGE,
        title: "Save image to Knovum",
        contexts: ["image"],
      });
      resolve();
    });
  });
}

export function installCaptureContextMenuListener(): void {
  if (!chrome.contextMenus || menuListenerInstalled) return;
  menuListenerInstalled = true;
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    void handleContextMenuClick(info, tab);
  });
}

export function syncCaptureContextMenus(): Promise<void> {
  if (!chrome.contextMenus) return Promise.resolve();
  menuSyncChain = menuSyncChain.then(recreateContextMenus, recreateContextMenus);
  return menuSyncChain;
}
