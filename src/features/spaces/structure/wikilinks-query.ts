import { queryClient } from "../../../foundation/query/query-client";

function spaceWikiLinksKey(spaceId: string) {
  return ["spaces", spaceId, "wikilinks"] as const;
}

export function nodeWikiLinksKey(spaceId: string, nodeId: string) {
  return ["spaces", spaceId, "wikilinks", nodeId] as const;
}

export function invalidateSpaceWikiLinks(spaceId: string) {
  return queryClient.invalidateQueries({ queryKey: spaceWikiLinksKey(spaceId) });
}
