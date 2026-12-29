import { extractHost } from "../gateway/client";
import type { ExtractedWebSection } from "../gateway/knowledge-api";
import type { RawExtractedPage } from "./extract-page-script";

export interface ExtractedPageSnapshot {
  readonly tabId: number | null;
  readonly url: string;
  readonly canonicalUrl: string | null;
  readonly title: string;
  readonly host: string;
  readonly favIconUrl: string | null;
  readonly description: string;
  readonly selectionText: string;
  readonly contentPreview: string;
  readonly sections: readonly ExtractedWebSection[];
  readonly clippable: boolean;
}

const EMPTY_RAW: RawExtractedPage = {
  title: "",
  canonicalUrl: "",
  description: "",
  selectionText: "",
  contentPreview: "",
  sections: [],
};

function isHttpUrl(raw: string | undefined): raw is string {
  return Boolean(raw && (raw.startsWith("https://") || raw.startsWith("http://")));
}

/** Self-contained selection reader executed across all frames (main + iframes + text inputs). */
function readFrameSelection(): string {
  const domSel = String(globalThis.getSelection() ?? "").trim();
  if (domSel) return domSel.slice(0, 4_000);
  const el = document.activeElement;
  if ((el instanceof HTMLInputElement && el.type !== "password") || el instanceof HTMLTextAreaElement) {
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (end > start) return el.value.slice(start, end).trim().slice(0, 4_000);
  }
  return "";
}

async function runReadabilityExtractor(tabId: number): Promise<RawExtractedPage> {
  try {
    const [result] = (await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      files: ["extract-page.js"],
    })) as Array<{ result?: RawExtractedPage }>;
    return result?.result ?? EMPTY_RAW;
  } catch {
    return EMPTY_RAW;
  }
}

async function readSelectionAcrossFrames(tabId: number): Promise<string> {
  try {
    const frames = (await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: readFrameSelection,
    })) as Array<{ result?: string }>;
    for (const frame of frames) {
      const text = frame.result?.trim();
      if (text) return text.replace(/\s+/gu, " ").trim().slice(0, 4_000);
    }
    return "";
  } catch {
    return "";
  }
}

export async function extractTabSnapshot(
  tabId: number,
  fallbackUrl: string,
  fallbackTitle: string,
  favIconUrl?: string,
): Promise<ExtractedPageSnapshot> {
  const [raw, frameSelection] = await Promise.all([
    runReadabilityExtractor(tabId),
    readSelectionAcrossFrames(tabId),
  ]);
  const host = extractHost(fallbackUrl);

  return {
    tabId,
    url: fallbackUrl,
    canonicalUrl: isHttpUrl(raw.canonicalUrl) ? raw.canonicalUrl : null,
    title: raw.title || fallbackTitle.trim() || host,
    host,
    favIconUrl: isHttpUrl(favIconUrl) ? favIconUrl : null,
    description: raw.description,
    selectionText: frameSelection || raw.selectionText,
    contentPreview: raw.contentPreview,
    sections: raw.sections,
    clippable: true,
  };
}

export async function inspectCurrentTab(): Promise<ExtractedPageSnapshot> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ?? "";
  if (!tab?.id || !isHttpUrl(url)) {
    return {
      tabId: tab?.id ?? null,
      url,
      canonicalUrl: null,
      title: "",
      host: "",
      favIconUrl: null,
      description: "",
      selectionText: "",
      contentPreview: "",
      sections: [],
      clippable: false,
    };
  }
  return extractTabSnapshot(tab.id, url, tab.title ?? "", tab.favIconUrl);
}
