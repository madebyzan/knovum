const EXPLICIT_HTTP_RE = /^https?:\/\//iu;
const LOCAL_HOST_RE = /^(?:localhost|\[::1\])(?::(\d{1,5}))?(?:[/?#].*)?$/iu;
const SINGLE_LABEL_HOST_PORT_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?:(\d{1,5})(?:[/?#].*)?$/iu;
const IPV4_INPUT_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?(?:[/?#].*)?$/u;
const DOMAIN_HOST_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::(\d{1,5}))?(?:[/?#].*)?$/iu;
const DEFAULT_SEARCH_URL = "https://www.bing.com/search?q=";

function isValidPort(rawPort?: string): boolean {
  if (!rawPort) return true;
  const port = Number(rawPort);
  return Number.isInteger(port) && port >= 1 && port <= 65_535;
}

function matchesWithValidPort(re: RegExp, raw: string): boolean {
  const match = re.exec(raw);
  return match !== null && isValidPort(match[1]);
}

function parseValidIpv4Octets(raw: string): [number, number, number, number] | null {
  const match = IPV4_INPUT_RE.exec(raw);
  if (!match || !isValidPort(match[5])) return null;
  const octets = match.slice(1, 5).map(Number) as [number, number, number, number];
  return octets.every((n) => n >= 0 && n <= 255) ? octets : null;
}

function isLocalOrPrivateIpv4(octets: [number, number, number, number]): boolean {
  const [a, b] = octets;
  return a === 0 || a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function isValidExplicitHttpUrl(raw: string): boolean {
  if (!EXPLICIT_HTTP_RE.test(raw)) return false;
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function looksLikeBrowserUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/u.test(trimmed)) return false;
  return (
    isValidExplicitHttpUrl(trimmed) ||
    matchesWithValidPort(LOCAL_HOST_RE, trimmed) ||
    matchesWithValidPort(SINGLE_LABEL_HOST_PORT_RE, trimmed) ||
    parseValidIpv4Octets(trimmed) !== null ||
    matchesWithValidPort(DOMAIN_HOST_RE, trimmed)
  );
}

export function normalizeBrowserInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (isValidExplicitHttpUrl(trimmed)) return trimmed;
  if (!/\s/u.test(trimmed)) {
    if (
      matchesWithValidPort(LOCAL_HOST_RE, trimmed) ||
      matchesWithValidPort(SINGLE_LABEL_HOST_PORT_RE, trimmed)
    ) {
      return `http://${trimmed}`;
    }
    const octets = parseValidIpv4Octets(trimmed);
    if (octets) return `${isLocalOrPrivateIpv4(octets) ? "http" : "https"}://${trimmed}`;
    if (matchesWithValidPort(DOMAIN_HOST_RE, trimmed)) return `https://${trimmed}`;
  }
  return `${DEFAULT_SEARCH_URL}${encodeURIComponent(trimmed)}`;
}

export function formatCompactBrowserUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    const host = parsed.host.replace(/^www\./u, "");
    const suffix =
      parsed.pathname === "/" && !parsed.search && !parsed.hash
        ? ""
        : `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return `${host}${suffix}`;
  } catch {
    return raw;
  }
}

export function browserTabLabelFromUrl(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./u, "");
  } catch {
    return url.slice(0, 24);
  }
}

export function faviconUrlFromUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? `${parsed.origin}/favicon.ico`
      : undefined;
  } catch {
    return undefined;
  }
}
