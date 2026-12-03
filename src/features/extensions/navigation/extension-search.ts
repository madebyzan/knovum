/** Normalizes the extensions search query once per view so filters never re-normalize per item. */
export function normalizeExtensionSearch(query: string): string {
  return query.trim().toLowerCase();
}

/** Whether an extension matches the normalized search query across its displayed terms. */
export function matchesExtensionSearch(
  terms: readonly (string | null | undefined)[],
  normalizedQuery: string,
): boolean {
  return terms.join(" ").toLowerCase().includes(normalizedQuery);
}
