import { withoutProtocol, withoutTrailingSlash } from "ufo";

function normalizeHostCandidate(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  const withoutScheme = /^https?:\/\//u.test(trimmed) ? withoutProtocol(trimmed) : trimmed;
  const withoutWww = withoutScheme.replace(/^www\./u, "");
  return withoutWww ? withoutTrailingSlash(withoutWww) : "";
}

export function isRedundantWebsiteHost(siteName: string, host: string): boolean {
  return normalizeHostCandidate(siteName) === normalizeHostCandidate(host);
}
