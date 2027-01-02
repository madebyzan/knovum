export interface StoredGatewayConfig {
  readonly gatewayPort: number;
  readonly token: string;
  readonly clientName?: string;
}

export const DEFAULT_GATEWAY_PORT = 47821;
export const GATEWAY_STORAGE_KEY = "knovumBridgeConfig";
const MIN_GATEWAY_PORT = 1024;
const MAX_GATEWAY_PORT = 65535;

export function isValidGatewayPort(port: number): boolean {
  return Number.isInteger(port) && port >= MIN_GATEWAY_PORT && port <= MAX_GATEWAY_PORT;
}

export function buildGatewayBaseUrl(port: number): string {
  if (!isValidGatewayPort(port)) {
    throw new RangeError(
      `Invalid gateway port ${String(port)}: must be an integer between ${MIN_GATEWAY_PORT} and ${MAX_GATEWAY_PORT}.`,
    );
  }
  return `http://127.0.0.1:${port}/api/v1`;
}

export function buildAuthHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

export function buildJsonAuthHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

export function extractHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./u, "");
  } catch {
    return "";
  }
}

export function getExtensionVersion(): string {
  const manifest = chrome.runtime.getManifest();
  return manifest.version_name?.trim() || manifest.version;
}

interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly (string | number)[];
}

function parseSemver(raw: string): ParsedSemver | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/u.exec(raw.trim());
  if (!match) return null;
  const prerelease = match[4]
    ? match[4].split(".").map((part) => (/^\d+$/u.test(part) ? Number.parseInt(part, 10) : part))
    : [];
  return {
    major: Number.parseInt(match[1]!, 10),
    minor: Number.parseInt(match[2]!, 10),
    patch: Number.parseInt(match[3]!, 10),
    prerelease,
  };
}

function comparePrereleasePart(x: string | number | undefined, y: string | number | undefined): number {
  if (x === y) return 0;
  if (x === undefined) return -1;
  if (y === undefined) return 1;
  if (typeof x === "number" && typeof y === "number") return x - y;
  if (typeof x === "number") return -1;
  if (typeof y === "number") return 1;
  return x > y ? 1 : -1;
}

function comparePrerelease(a: readonly (string | number)[], b: readonly (string | number)[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = comparePrereleasePart(a[i], b[i]);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Returns true when `remote` is strictly newer than `local` according to SemVer precedence. */
export function isNewerVersion(remote: string, local: string): boolean {
  const a = parseSemver(remote);
  const b = parseSemver(local);
  if (!a || !b) return false;
  const coreDiff = a.major - b.major || a.minor - b.minor || a.patch - b.patch;
  if (coreDiff !== 0) return coreDiff > 0;
  return comparePrerelease(a.prerelease, b.prerelease) > 0;
}

export async function loadGatewayConfig(): Promise<StoredGatewayConfig | null> {
  const result = await chrome.storage.local.get(GATEWAY_STORAGE_KEY);
  const raw = result[GATEWAY_STORAGE_KEY] as Partial<StoredGatewayConfig> | undefined;
  const token = typeof raw?.token === "string" ? raw.token.trim() : "";
  if (!token) return null;
  const gatewayPort =
    typeof raw?.gatewayPort === "number" && isValidGatewayPort(raw.gatewayPort)
      ? raw.gatewayPort
      : DEFAULT_GATEWAY_PORT;
  return {
    gatewayPort,
    token,
    ...(raw?.clientName ? { clientName: raw.clientName } : {}),
  };
}

export async function saveGatewayConfig(config: StoredGatewayConfig): Promise<void> {
  await chrome.storage.local.set({ [GATEWAY_STORAGE_KEY]: config });
}

export async function clearGatewayConfig(): Promise<void> {
  await chrome.storage.local.remove(GATEWAY_STORAGE_KEY);
}

export async function readGatewayError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
    message?: string;
  };
  const code = body.error?.code;
  const message = body.error?.message || body.message;
  if (code && message) return `${message} (${code})`;
  return message || code || fallback;
}

export type GatewayPairResult =
  | { readonly ok: true; readonly config: StoredGatewayConfig }
  | { readonly ok: false; readonly error: string };

async function persistIssuedGatewayClient(port: number, response: Response): Promise<GatewayPairResult> {
  if (!response.ok) return { ok: false, error: await readGatewayError(response, `HTTP ${response.status}`) };
  const issued = (await response.json()) as { token?: unknown; client?: { name?: string } };
  const token = typeof issued?.token === "string" ? issued.token.trim() : "";
  if (!token) return { ok: false, error: "Gateway returned an empty pairing token." };
  const clientName = issued.client?.name;
  const config: StoredGatewayConfig = {
    gatewayPort: port,
    token,
    ...(clientName ? { clientName } : {}),
  };
  await saveGatewayConfig(config);
  return { ok: true, config };
}

export async function probeGatewayHealth(
  port = DEFAULT_GATEWAY_PORT,
): Promise<{ readonly ok: boolean; readonly version?: string }> {
  if (!isValidGatewayPort(port)) return { ok: false };
  try {
    const response = await fetch(`${buildGatewayBaseUrl(port)}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) return { ok: false };
    const body = (await response.json().catch(() => ({}))) as {
      companionExtensionVersion?: unknown;
      version?: unknown;
    };
    const version =
      typeof body.companionExtensionVersion === "string"
        ? body.companionExtensionVersion
        : typeof body.version === "string"
          ? body.version
          : undefined;
    return { ok: true, ...(version ? { version } : {}) };
  } catch {
    return { ok: false };
  }
}

export async function requestCompanionApproval(
  port = DEFAULT_GATEWAY_PORT,
  clientName = "Chrome Companion",
): Promise<GatewayPairResult> {
  if (!isValidGatewayPort(port)) {
    return {
      ok: false,
      error: `Gateway port must be an integer between ${MIN_GATEWAY_PORT} and ${MAX_GATEWAY_PORT}.`,
    };
  }
  try {
    const response = await fetch(`${buildGatewayBaseUrl(port)}/pair/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientName }),
      signal: AbortSignal.timeout(125_000),
    });
    return await persistIssuedGatewayClient(port, response);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function pairWithGateway(port: number, code: string): Promise<GatewayPairResult> {
  if (!isValidGatewayPort(port)) {
    return {
      ok: false,
      error: `Gateway port must be an integer between ${MIN_GATEWAY_PORT} and ${MAX_GATEWAY_PORT}.`,
    };
  }
  try {
    const response = await fetch(`${buildGatewayBaseUrl(port)}/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code.trim() }),
      signal: AbortSignal.timeout(8_000),
    });
    return await persistIssuedGatewayClient(port, response);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
