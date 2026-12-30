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

export function gatewayBase(port: number): string {
  if (!isValidGatewayPort(port)) {
    throw new RangeError(
      `Invalid gateway port ${String(port)}: must be an integer between ${MIN_GATEWAY_PORT} and ${MAX_GATEWAY_PORT}.`,
    );
  }
  return `http://127.0.0.1:${port}/api/v1`;
}

export function authHeaders(token: string, json = false): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

export function extractHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./u, "");
  } catch {
    return "";
  }
}

export function getExtensionVersion(): string {
  return chrome.runtime.getManifest().version;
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

export async function readGatewayError(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
    message?: string;
  };
  const code = body.error?.code;
  const message = body.error?.message || body.message;
  if (code && message) return `${message} (${code})`;
  return message || code || fallback;
}

export async function pairWithGateway(
  port: number,
  code: string,
): Promise<
  { readonly ok: true; readonly config: StoredGatewayConfig } | { readonly ok: false; readonly error: string }
> {
  if (!isValidGatewayPort(port)) {
    return {
      ok: false,
      error: `Gateway port must be an integer between ${MIN_GATEWAY_PORT} and ${MAX_GATEWAY_PORT}.`,
    };
  }
  try {
    const res = await fetch(`${gatewayBase(port)}/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code.trim() }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return { ok: false, error: await readGatewayError(res, `HTTP ${res.status}`) };
    const issued = (await res.json()) as { token?: unknown; client?: { name?: string } };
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
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
