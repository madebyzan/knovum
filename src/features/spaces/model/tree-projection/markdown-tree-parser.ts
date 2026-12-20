import type { TreeProjectionBadge, TreeProjectionItem } from "../../../../shared/ui/tree-projection-geometry";
import type { GroundedCitation } from "../knowledge/schema/grounded-citation";

export interface MarkdownTreeBranch {
  readonly id: string;
  readonly title: string;
  readonly level: number;
  readonly body: string;
  readonly headingIndex: number;
  readonly citationIndices: readonly number[];
  readonly staleCitationCount: number;
  readonly hasUncitedProse: boolean;
  readonly children: readonly MarkdownTreeBranch[];
}

export interface MarkdownTreeDocument {
  readonly title: string;
  readonly preamble: string;
  readonly branches: readonly MarkdownTreeBranch[];
}

export interface MarkdownTreeBadgeLabels {
  readonly citations: (count: number) => string;
  readonly stale: (count: number) => string;
  readonly uncited: string;
}

interface RawHeadingSection {
  readonly id: string;
  readonly title: string;
  readonly level: number;
  readonly headingIndex: number;
  readonly bodyLines: string[];
}

interface MutableBranch {
  id: string;
  title: string;
  level: number;
  body: string;
  headingIndex: number;
  citationIndices: readonly number[];
  staleCitationCount: number;
  hasUncitedProse: boolean;
  children: MutableBranch[];
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/u;
const FENCE_RE = /^(`{3,}|~{3,})/u;
const CITATION_MARKER_RE = /\[(\d+)\](?!\()/gu;
const FOOTNOTE_CITATION_RE = /\[\^(\d+)\]/gu;

function extractCitationIndices(text: string): number[] {
  const indices = new Set<number>();
  for (const regex of [CITATION_MARKER_RE, FOOTNOTE_CITATION_RE]) {
    for (const match of text.matchAll(regex)) {
      const parsed = Number.parseInt(match[1] ?? "", 10);
      if (Number.isInteger(parsed) && parsed > 0) indices.add(parsed);
    }
  }
  return [...indices].toSorted((a, b) => a - b);
}

function countStaleCitations(
  indices: readonly number[],
  citationByIndex: ReadonlyMap<number, GroundedCitation>,
): number {
  let stale = 0;
  for (const index of indices) {
    const citation = citationByIndex.get(index);
    if (citation && citation.state !== "current") stale += 1;
  }
  return stale;
}

function hasSubstantiveProse(body: string): boolean {
  const plain = body
    .replace(/```[\s\S]*?```/gu, "")
    .replace(/[#>*`_\-[\]()]/gu, " ")
    .trim();
  return plain.length >= 24;
}

function updateFenceState(line: string, activeFence: string | undefined): string | undefined {
  const match = FENCE_RE.exec(line.trimStart());
  if (!match) return activeFence;
  const marker = match[1] ?? "";
  if (!activeFence) return marker;
  if (marker[0] === activeFence[0] && marker.length >= activeFence.length) return undefined;
  return activeFence;
}

function scanFlatSections(markdown: string): {
  readonly preamble: string;
  readonly sections: readonly RawHeadingSection[];
} {
  const lines = markdown.replace(/\r\n?/gu, "\n").split("\n");
  const preambleLines: string[] = [];
  const sections: RawHeadingSection[] = [];
  let activeFence: string | undefined;

  for (const line of lines) {
    activeFence = updateFenceState(line, activeFence);
    const headingMatch = !activeFence ? HEADING_RE.exec(line) : null;
    if (headingMatch) {
      const headingIndex = sections.length;
      sections.push({
        id: `md-branch-${headingIndex}`,
        title: (headingMatch[2] ?? "").trim(),
        level: (headingMatch[1] ?? "#").length,
        headingIndex,
        bodyLines: [],
      });
      continue;
    }
    const current = sections.at(-1);
    if (current) current.bodyLines.push(line);
    else preambleLines.push(line);
  }

  return { preamble: preambleLines.join("\n").trim(), sections };
}

function nestSections(
  sections: readonly RawHeadingSection[],
  citationByIndex: ReadonlyMap<number, GroundedCitation>,
): MutableBranch[] {
  const roots: MutableBranch[] = [];
  const stack: MutableBranch[] = [];

  for (const section of sections) {
    const body = section.bodyLines.join("\n").trim();
    const citationIndices = extractCitationIndices(`${section.title}\n${body}`);
    const branch: MutableBranch = {
      id: section.id,
      title: section.title,
      level: section.level,
      body,
      headingIndex: section.headingIndex,
      citationIndices,
      staleCitationCount: countStaleCitations(citationIndices, citationByIndex),
      hasUncitedProse: citationIndices.length === 0 && hasSubstantiveProse(body),
      children: [],
    };
    while (stack.length && (stack.at(-1)?.level ?? 0) >= branch.level) stack.pop();
    const parent = stack.at(-1);
    if (parent) parent.children.push(branch);
    else roots.push(branch);
    stack.push(branch);
  }
  return roots;
}

export function parseMarkdownToTree(
  documentTitle: string,
  markdown: string,
  citations: readonly GroundedCitation[] = [],
): MarkdownTreeDocument {
  const citationByIndex = new Map<number, GroundedCitation>();
  for (const citation of citations) citationByIndex.set(citation.index, citation);
  const { preamble, sections } = scanFlatSections(markdown);
  return {
    title: documentTitle.trim() || "Untitled",
    preamble,
    branches: nestSections(sections, citationByIndex),
  };
}

function serializeBranch(branch: MarkdownTreeBranch, depth: number, chunks: string[]) {
  const level = Math.min(6, Math.max(1, depth));
  const heading = `${"#".repeat(level)} ${branch.title.trim() || "Untitled"}`;
  chunks.push(branch.body.trim() ? `${heading}\n\n${branch.body.trim()}` : heading);
  for (const child of branch.children) serializeBranch(child, level + 1, chunks);
}

export function serializeMarkdownTree(doc: MarkdownTreeDocument): string {
  const chunks: string[] = [];
  if (doc.preamble.trim()) chunks.push(doc.preamble.trim());
  for (const branch of doc.branches) serializeBranch(branch, 1, chunks);
  return chunks.join("\n\n");
}

function summarizeBranchSubtitle(body: string): string | undefined {
  const firstLine = body
    .split("\n")
    .map((line) => line.replace(/^[-*+]\s+/u, "").trim())
    .find(Boolean);
  if (!firstLine) return undefined;
  return firstLine.length > 56 ? `${firstLine.slice(0, 55)}…` : firstLine;
}

function projectMarkdownBranch(
  branch: MarkdownTreeBranch,
  labels: MarkdownTreeBadgeLabels,
): TreeProjectionItem {
  const badges: TreeProjectionBadge[] = [];
  if (branch.citationIndices.length > 0) {
    badges.push({
      label: labels.citations(branch.citationIndices.length),
      tone: branch.staleCitationCount > 0 ? "warning" : "success",
    });
  }
  if (branch.staleCitationCount > 0) {
    badges.push({ label: labels.stale(branch.staleCitationCount), tone: "danger" });
  } else if (branch.hasUncitedProse) {
    badges.push({ label: labels.uncited, tone: "warning" });
  }
  return {
    id: branch.id,
    title: branch.title,
    subtitle: summarizeBranchSubtitle(branch.body),
    level: branch.level,
    badges,
    children: branch.children.map((child) => projectMarkdownBranch(child, labels)),
  };
}

export function markdownTreeToProjectionItem(
  doc: MarkdownTreeDocument,
  labels: MarkdownTreeBadgeLabels,
): TreeProjectionItem {
  return {
    id: "__root__",
    title: doc.title,
    subtitle: summarizeBranchSubtitle(doc.preamble),
    level: 0,
    children: doc.branches.map((branch) => projectMarkdownBranch(branch, labels)),
  };
}
