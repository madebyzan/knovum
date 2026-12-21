import type { MindMapBranchColorIndex, MindMapLayoutGeometry, MindMapLayoutNode } from "./mind-map-document";

const SVG_BRANCH_HEX: Record<MindMapBranchColorIndex, string> = {
  0: "#2563EB",
  1: "#0D9488",
  2: "#D97706",
  3: "#9333EA",
  4: "#DB2777",
  5: "#16A34A",
};

const SVG_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", sans-serif';

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function renderNodeSvg(node: MindMapLayoutNode): string {
  const color = SVG_BRANCH_HEX[node.colorIndex];
  const centerY = node.yPx + node.heightPx / 2;
  const text = escapeXml(node.title);

  if (node.depth === 0) {
    return [
      `<rect x="${node.xPx}" y="${node.yPx}" width="${node.widthPx}" height="${node.heightPx}" rx="12" fill="#242529" />`,
      `<text x="${node.xPx + node.widthPx / 2}" y="${centerY}" text-anchor="middle" dominant-baseline="central" font-family="${SVG_FONT_STACK}" font-size="14" font-weight="600" fill="#FAFAFB">${text}</text>`,
    ].join("");
  }

  if (node.depth === 1) {
    const accentX = node.side === "left" ? node.xPx + node.widthPx - 4 : node.xPx;
    return [
      `<rect x="${node.xPx}" y="${node.yPx}" width="${node.widthPx}" height="${node.heightPx}" rx="9" fill="#FFFFFF" stroke="#E4E4E7" stroke-width="1" />`,
      `<rect x="${accentX}" y="${node.yPx + 6}" width="3.5" height="${Math.max(8, node.heightPx - 12)}" rx="2" fill="${color}" />`,
      `<text x="${node.xPx + 14}" y="${centerY}" dominant-baseline="central" font-family="${SVG_FONT_STACK}" font-size="13" font-weight="500" fill="#242529">${text}</text>`,
    ].join("");
  }

  const textX = node.side === "left" ? node.xPx + node.widthPx - 10 : node.xPx + 10;
  const anchor = node.side === "left" ? "end" : "start";
  return [
    `<rect x="${node.xPx}" y="${node.yPx}" width="${node.widthPx}" height="${node.heightPx}" rx="7" fill="#FFFFFF" fill-opacity="0.72" />`,
    `<text x="${textX}" y="${centerY}" text-anchor="${anchor}" dominant-baseline="central" font-family="${SVG_FONT_STACK}" font-size="12.5" font-weight="400" fill="#3F4148">${text}</text>`,
  ].join("");
}

/**
 * Serializes the computed mind-map geometry to a clean standalone SVG document.
 */
export function serializeMindMapToSvg(geometry: MindMapLayoutGeometry): string {
  const edges = geometry.edges
    .map((edge) => {
      const color = SVG_BRANCH_HEX[edge.colorIndex];
      const strokeWidth = edge.depth === 1 ? 2 : 1.4;
      const opacity = edge.depth === 1 ? 0.72 : 0.48;
      return `<path d="${edge.path}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${strokeWidth}" stroke-linecap="round" />`;
    })
    .join("\n  ");

  const nodes = geometry.nodes.map(renderNodeSvg).join("\n  ");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${geometry.widthPx}" height="${geometry.heightPx}" viewBox="0 0 ${geometry.widthPx} ${geometry.heightPx}">`,
    `  <rect width="100%" height="100%" fill="#FAFAFB" />`,
    `  ${edges}`,
    `  ${nodes}`,
    `</svg>`,
  ].join("\n");
}
