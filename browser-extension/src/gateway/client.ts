export interface StoredGatewayConfig {
  readonly gatewayPort: number;
  readonly token: string;
  readonly clientName?: string;
}

export const DEFAULT_GATEWAY_PORT = 47821;
export const GATEWAY_STORAGE_KEY = "knovumBridgeConfig";

export function gatewayBase(port: number): string {
  return `http://127.0.0.1:${port}/api/v1`;
}

export function getExtensionVersion(): string {
  return chrome.runtime.getManifest().version;
}

export async function loadGatewayConfig(): Promise<StoredGatewayConfig | null> {
  const result = await chrome.storage.local.get(GATEWAY_STORAGE_KEY);
  const raw = result[GATEWAY_STORAGE_KEY] as Partial<StoredGatewayConfig> | undefined;
  if (!raw?.token) return null;
  return {
    gatewayPort: raw.gatewayPort || DEFAULT_GATEWAY_PORT,
    token: raw.token,
    ...(raw.clientName ? { clientName: raw.clientName } : {}),
  };
}

export async function saveGatewayConfig(config: StoredGatewayConfig): Promise<void> {
  await chrome.storage.local.set({ [GATEWAY_STORAGE_KEY]: config });
}

export async function clearGatewayConfig(): Promise<void> {
  await chrome.storage.local.remove(GATEWAY_STORAGE_KEY);
}

async function readPairError(res: Response): Promise<string> {
  const err = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
  const code = err.error?.code;
  const message = err.error?.message;
  if (code && message) return `${message} (${code})`;
  return message || code || `HTTP ${res.status}`;
}

export async function pairWithGateway(
  port: number,
  code: string,
): Promise<
  { readonly ok: true; readonly config: StoredGatewayConfig } | { readonly ok: false; readonly error: string }
> {
  try {
    const res = await fetch(`${gatewayBase(port)}/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code.trim() }),
    });
    if (!res.ok) return { ok: false, error: await readPairError(res) };
    const issued = (await res.json()) as { token: string; client?: { name?: string } };
    const clientName = issued.client?.name;
    const config: StoredGatewayConfig = {
      gatewayPort: port,
      token: issued.token,
      ...(clientName ? { clientName } : {}),
    };
    await saveGatewayConfig(config);
    return { ok: true, config };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
