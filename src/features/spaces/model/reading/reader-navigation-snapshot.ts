import { z } from "zod";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import { knowledgeLocationLabel } from "../knowledge/location-label";
import {
  knowledgeLocatorSchema,
  type KnowledgeLocation,
  type KnowledgeLocator,
} from "../knowledge/schema/chunk";

export type ReaderCitationState = "current" | "stale";

export type ReaderPaneKind = "read" | "info";

export const readerViewStateSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("prose"),
      scrollTop: z.number().finite().nonnegative(),
      activeHeadingId: z.string().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("pdf"),
      page: z.number().int().positive(),
      scalePercent: z.number().finite().positive().optional(),
      spreadMode: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
      rotation: z.number().int().nonnegative().optional(),
      scrollTop: z.number().finite().nonnegative().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("slides"),
      slideNumber: z.number().int().positive(),
      layoutMode: z.enum(["single", "continuous"]).optional(),
      showNotes: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("media"),
      currentMs: z.number().finite().nonnegative(),
      autoFollow: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("spreadsheet"),
      sheetName: z.string().min(1).optional(),
      activeRow: z.number().int().nonnegative().optional(),
      activeCol: z.number().int().nonnegative().optional(),
    })
    .strict(),
]);

export type ReaderViewState = z.infer<typeof readerViewStateSchema>;

export const savedReaderSnapshotSchema = z
  .object({
    nodeId: z.string().min(1),
    pane: z.enum(["read", "info"]),
    locator: knowledgeLocatorSchema.optional(),
    quote: z.string().max(64_000).optional(),
    viewState: readerViewStateSchema.optional(),
  })
  .strict();

export type SavedReaderSnapshot = z.infer<typeof savedReaderSnapshotSchema>;

/** Serializable reading position snapshot used across primary and reference navigation stacks. */
export interface ReaderLocationSnapshot {
  nodeId: string;
  pane: ReaderPaneKind;
  locator?: KnowledgeLocator | undefined;
  quote?: string | undefined;
  viewState?: ReaderViewState | undefined;
  citationState?: ReaderCitationState | undefined;
  nodeTitle?: string | undefined;
}

function opt(value: string | number | undefined): string {
  return value === undefined ? "" : String(value);
}

function nonEmptyTrimmed(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function structuredLocationSignature(location: KnowledgeLocation): string | undefined {
  switch (location.kind) {
    case "node":
      return "node";
    case "pdf":
      return `pdf:${location.page}`;
    case "media":
      return `media:${location.startMs}-${location.endMs}`;
    case "slides":
      return `slides:${location.slide}:${opt(location.element)}`;
    case "sheet":
      return `sheet:${location.sheet}:${opt(location.range)}:${opt(location.element)}`;
    case "word":
      return `word:${location.section}:${location.element}:${opt(location.part)}:${location.headingPath.join("/")}`;
    default:
      return undefined;
  }
}

function proseLocationSignature(location: KnowledgeLocation): string {
  switch (location.kind) {
    case "markdown":
      return `markdown:${opt(location.heading)}:${opt(location.startOffset)}-${opt(location.endOffset)}`;
    case "note":
      return `note:${opt(location.blockId)}:${opt(location.startOffset)}-${opt(location.endOffset)}`;
    case "website":
      return `website:${opt(location.section)}:${opt(location.startOffset)}-${opt(location.endOffset)}`;
    case "code":
      return `code:${opt(location.path)}:${location.lineStart}-${location.lineEnd}`;
    default:
      return "node";
  }
}

function locationSignature(location: KnowledgeLocation): string {
  return structuredLocationSignature(location) ?? proseLocationSignature(location);
}

/**
 * Deterministic location identity distinguishing same-source visits at different positions
 * while collapsing repeated activation of the exact same `(nodeId, pane, locator, quote)`.
 */
export function readerLocationIdentity(snapshot: ReaderLocationSnapshot): string {
  const loc = snapshot.locator ? locationSignature(snapshot.locator.location) : "";
  const quote = (snapshot.quote ?? snapshot.locator?.quote?.exact ?? "").trim();
  return `${snapshot.nodeId}|${snapshot.pane}|${loc}|${quote}`;
}

export function sameReaderLocation(
  first: ReaderLocationSnapshot | undefined,
  second: ReaderLocationSnapshot | undefined,
): boolean {
  if (!first || !second) return false;
  return readerLocationIdentity(first) === readerLocationIdentity(second);
}

function formatStructuredLocation(location: KnowledgeLocation): string | undefined {
  switch (location.kind) {
    case "pdf":
      return `p.${location.page}`;
    case "slides":
      return `#${location.slide}`;
    case "media":
      return formatDurationMs(location.startMs);
    case "sheet":
      return location.range ? `${location.sheet} · ${location.range}` : location.sheet;
    case "code":
      return `L${location.lineStart}–${location.lineEnd}`;
    default:
      return undefined;
  }
}

function formatProseLocation(location: KnowledgeLocation): string | undefined {
  switch (location.kind) {
    case "markdown":
      return nonEmptyTrimmed(location.heading);
    case "website":
      return nonEmptyTrimmed(location.section);
    case "word":
      return location.headingPath.at(-1) ?? `§${location.section + 1}`;
    default:
      return undefined;
  }
}

function formatViewStateLocation(viewState: ReaderViewState): string | undefined {
  switch (viewState.kind) {
    case "pdf":
      return `p.${viewState.page}`;
    case "slides":
      return `#${viewState.slideNumber}`;
    case "media":
      return formatDurationMs(Math.round(viewState.currentMs));
    case "spreadsheet":
      return viewState.sheetName;
    case "prose":
      return undefined;
  }
}

/** Compact human-readable location badge for breadcrumbs and reference headers. */
export function formatReaderSnapshotLocation(
  snapshot: Pick<ReaderLocationSnapshot, "locator" | "viewState">,
): string | undefined {
  const location = snapshot.locator?.location;
  if (location) return formatStructuredLocation(location) ?? formatProseLocation(location);
  return snapshot.viewState ? formatViewStateLocation(snapshot.viewState) : undefined;
}

/** Full descriptive location label used in tooltips and loop banners. */
export function describeReaderSnapshotLocation(
  snapshot: Pick<ReaderLocationSnapshot, "locator" | "viewState">,
): string | undefined {
  if (snapshot.locator) return knowledgeLocationLabel(snapshot.locator);
  return formatReaderSnapshotLocation(snapshot);
}

export function cloneReaderLocationSnapshot(snapshot: ReaderLocationSnapshot): ReaderLocationSnapshot {
  return {
    nodeId: snapshot.nodeId,
    pane: snapshot.pane,
    ...(snapshot.locator ? { locator: snapshot.locator } : {}),
    ...(snapshot.quote !== undefined ? { quote: snapshot.quote } : {}),
    ...(snapshot.viewState ? { viewState: { ...snapshot.viewState } } : {}),
    ...(snapshot.citationState ? { citationState: snapshot.citationState } : {}),
    ...(snapshot.nodeTitle !== undefined ? { nodeTitle: snapshot.nodeTitle } : {}),
  };
}
