import pLimit from "p-limit";

import { toDesktopAssetUrl } from "../../../foundation/desktop/asset-url";
import { logDesktopWarn } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../foundation/errors/error-format";
import type { StagedPublishAsset } from "../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { renderMermaidToPngBase64 } from "../../../shared/rich-content/mermaid/export";
import { stagePublishAsset } from "./publish-ipc";
import type { SourceInclusionState } from "./source-inclusion";

const MERMAID_FENCE_RE = /```mermaid[ \t]*\r?\n([\s\S]*?)```/giu;
const MAX_CACHED_DIAGRAMS = 32;
const stagedDiagramCache = new Map<string, Promise<StagedPublishAsset | null>>();
// Mermaid reconfigures global theme state during export, so serialize renders cleanly via p-limit.
const renderMermaidSerially = pLimit(1);

/** Extracts PNG pixel dimensions from IHDR header bytes (offset 16..24) in a base64 PNG string. */
function readPngBase64Dimensions(base64Data: string): { width: number | null; height: number | null } {
  try {
    const bin = atob(base64Data.slice(0, 40));
    if (bin.length < 24 || bin.charCodeAt(0) !== 0x89 || bin.slice(1, 4) !== "PNG") {
      return { width: null, height: null };
    }
    const readU32 = (offset: number) =>
      ((bin.charCodeAt(offset) << 24) |
        (bin.charCodeAt(offset + 1) << 16) |
        (bin.charCodeAt(offset + 2) << 8) |
        bin.charCodeAt(offset + 3)) >>>
      0;
    const width = readU32(16);
    const height = readU32(20);
    return width > 0 && height > 0 ? { width, height } : { width: null, height: null };
  } catch {
    return { width: null, height: null };
  }
}

function collectRawSourceMarkdown(sources: readonly SourceInclusionState[]): string {
  return sources
    .map((item) => {
      const parts: string[] = [];
      if (item.includeOwnNotes && item.node.ownText.trim()) parts.push(item.node.ownText.trim());
      if (item.includeQuotes && item.node.quotedExcerpts.length > 0) {
        parts.push(item.node.quotedExcerpts.join("\n\n"));
      }
      return parts.join("\n\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

/** Extracts unique trimmed Mermaid diagram sources from a Markdown string. */
function extractMermaidDiagrams(markdown: string): string[] {
  const seen = new Set<string>();
  const diagrams: string[] = [];
  for (const match of markdown.matchAll(MERMAID_FENCE_RE)) {
    const code = match[1]?.trim() ?? "";
    if (!code || seen.has(code)) continue;
    seen.add(code);
    diagrams.push(code);
  }
  return diagrams;
}

/**
 * Renders Mermaid code blocks in the active publish sources into 2x Retina PNG assets and stages
 * them via Tauri IPC (with bounded in-flight promise caching by diagram source), so platforms
 * without native Mermaid support preserve user diagrams losslessly instead of discarding them.
 */
function stageSingleDiagram(code: string, index: number): Promise<StagedPublishAsset | null> {
  const cached = stagedDiagramCache.get(code);
  if (cached) return cached;

  const task = (async (): Promise<StagedPublishAsset | null> => {
    try {
      const base64Data = await renderMermaidSerially(() => renderMermaidToPngBase64(code));
      if (!base64Data) {
        stagedDiagramCache.delete(code);
        return null;
      }
      const { width, height } = readPngBase64Dimensions(base64Data);
      return await stagePublishAsset({
        fileName: `diagram-${index + 1}.png`,
        mimeType: "image/png",
        base64Data,
        width,
        height,
        kind: "rendered_card",
      });
    } catch (caught) {
      void logDesktopWarn(
        `Failed to rasterize Mermaid diagram #${index + 1}: ${formatErrorDiagnostic(caught)}`,
      );
      stagedDiagramCache.delete(code);
      return null;
    }
  })();

  if (stagedDiagramCache.size >= MAX_CACHED_DIAGRAMS) {
    const oldestKey = stagedDiagramCache.keys().next().value;
    if (oldestKey !== undefined) stagedDiagramCache.delete(oldestKey);
  }
  stagedDiagramCache.set(code, task);
  return task;
}

export async function stageMermaidDiagramsForSources(
  sources: readonly SourceInclusionState[],
): Promise<Map<string, StagedPublishAsset>> {
  const codes = extractMermaidDiagrams(collectRawSourceMarkdown(sources));
  const result = new Map<string, StagedPublishAsset>();
  if (codes.length === 0) return result;
  const staged = await Promise.all(codes.map((code, idx) => stageSingleDiagram(code, idx)));
  for (let idx = 0; idx < codes.length; idx += 1) {
    const asset = staged[idx];
    if (asset) result.set(codes[idx]!, asset);
  }
  return result;
}

/**
 * Replaces ` ```mermaid ` blocks with inline Markdown image references to their staged PNG assets
 * when rasterized assets exist, returning both the rewritten Markdown and the referenced assets.
 */
export function inlineRasterizedMermaidDiagrams(
  markdown: string,
  diagramAssets: ReadonlyMap<string, StagedPublishAsset>,
): { markdown: string; assets: StagedPublishAsset[] } {
  if (diagramAssets.size === 0 || !markdown.includes("```")) {
    return { markdown, assets: [] };
  }
  const used: StagedPublishAsset[] = [];
  const seenIds = new Set<string>();
  const rewritten = markdown.replace(MERMAID_FENCE_RE, (full, rawCode: string) => {
    const asset = diagramAssets.get(rawCode.trim());
    if (!asset) return full;
    if (!seenIds.has(asset.assetId)) {
      seenIds.add(asset.assetId);
      used.push(asset);
    }
    return `![](${toDesktopAssetUrl(asset.assetPath)})`;
  });
  return { markdown: rewritten, assets: used };
}
