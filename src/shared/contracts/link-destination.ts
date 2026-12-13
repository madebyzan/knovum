/**
 * Where following a link leads. The window only ever shows the app, so a link never navigates it:
 * - `external`: a web page or a mail address, handed to the system;
 * - `node`: an internal Knovum Space node (`knovum-node://<nodeId>`), navigated in-app;
 * - `local`: a file path, which only a surface that knows what its paths name can follow — a
 *   conversation resolves its Agent's paths to what they became;
 * - `undefined`: nowhere — an in-page anchor, another scheme.
 */
export type LinkDestination = "external" | "local" | "node";

const KNOVUM_NODE_PROTOCOL = "knovum-node://";

/**
 * Shared DOMPurify URI allowlist for rendered Markdown and canvas rich text.
 * Keeps `knovum-node://` internal node links alongside `asset:` and standard web/mail schemes.
 */
export const ALLOWED_RICH_URI_REGEXP =
  /^(?:(?:(?:f|ht)tps?|asset|knovum-node|mailto|tel|callto|sms|cid|xmpp):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i;

const EXTERNAL = /^(?:https?|mailto):/iu;
const SCHEME = /^[a-z][a-z\d+.-]*:/iu;
// `C:\…` reads as a scheme; rendered Markdown percent-encodes its backslash.
const WINDOWS_DRIVE = /^[a-z]:(?:[\\/]|%5c)/iu;

export function parseKnovumNodeHref(href: string): string | null {
  const trimmed = href.trim();
  if (!trimmed.toLowerCase().startsWith(KNOVUM_NODE_PROTOCOL)) return null;
  const nodeId = trimmed.slice(KNOVUM_NODE_PROTOCOL.length).trim();
  if (!nodeId || /\s/u.test(nodeId)) return null;
  return nodeId;
}

export function linkDestination(href: string): LinkDestination | undefined {
  if (parseKnovumNodeHref(href)) return "node";
  if (EXTERNAL.test(href)) return "external";
  if (!href || href.startsWith("#") || href.startsWith("//")) return undefined;
  return WINDOWS_DRIVE.test(href) || !SCHEME.test(href) ? "local" : undefined;
}
