import { countBy } from "es-toolkit";

import type { UnifiedSearchMatch } from "./search-match";

export type SearchCategory = "all" | "notes" | "documents" | "media" | "images" | "web" | "structure";

export const SEARCH_CATEGORY_ORDER: readonly SearchCategory[] = [
  "all",
  "notes",
  "documents",
  "media",
  "images",
  "web",
  "structure",
];

export const SEARCH_CATEGORY_LABEL_KEY: Readonly<Record<SearchCategory, string>> = {
  all: "spaces.search.categories.all",
  notes: "spaces.search.categories.notes",
  documents: "spaces.search.categories.documents",
  media: "spaces.search.categories.media",
  images: "spaces.search.categories.images",
  web: "spaces.search.categories.web",
  structure: "spaces.search.categories.structure",
};

const CATEGORY_BY_NODE_KIND: Readonly<Record<string, Exclude<SearchCategory, "all" | "structure">>> = {
  note: "notes",
  markdown: "notes",
  text: "notes",
  object: "notes",
  file: "documents",
  code: "documents",
  audio: "media",
  video: "media",
  image: "images",
  website: "web",
};

export function classifySearchMatchCategory(
  match: Pick<UnifiedSearchMatch, "kind" | "nodeKind">,
): Exclude<SearchCategory, "all"> {
  if (match.kind === "structure") return "structure";
  return CATEGORY_BY_NODE_KIND[match.nodeKind] ?? "documents";
}

export function countSearchCategories(
  matches: readonly Pick<UnifiedSearchMatch, "kind" | "nodeKind">[],
): Record<SearchCategory, number> {
  const counted = countBy(matches, classifySearchMatchCategory);
  return {
    all: matches.length,
    notes: counted.notes ?? 0,
    documents: counted.documents ?? 0,
    media: counted.media ?? 0,
    images: counted.images ?? 0,
    web: counted.web ?? 0,
    structure: counted.structure ?? 0,
  };
}

export function filterSearchMatches<T extends Pick<UnifiedSearchMatch, "kind" | "nodeKind">>(
  matches: readonly T[],
  category: SearchCategory,
): T[] {
  if (category === "all") return [...matches];
  return matches.filter((match) => classifySearchMatchCategory(match) === category);
}
