import type { AdapterAssetBlob, AdapterRunJob, AdapterStatus } from "./adapters/adapter-contract";

export interface StoredGatewayConfig {
  gatewayPort: number;
  token: string;
  clientName?: string;
}

export interface PendingGatewayJob {
  recordId: string;
  spaceId: string;
  platformId: AdapterRunJob["platformId"];
  composeUrl: string;
  payload: AdapterRunJob["payload"];
  assets: Array<{
    assetId: string;
    fileName: string;
    mimeType: string;
    localPath?: string;
    byteSize: number;
  }>;
}

export const DEFAULT_GATEWAY_PORT = 47821;
export const EXTENSION_VERSION = "1.2.0";
export const GATEWAY_STORAGE_KEY = "knovumPublishBridgeConfig";
const CDP_DIRECT_VIDEO_THRESHOLD_BYTES = 10 * 1024 * 1024;

export function gatewayBase(port: number): string {
  return `http://127.0.0.1:${port}/api/v1`;
}

export async function loadGatewayConfig(): Promise<StoredGatewayConfig | null> {
  const result = await chrome.storage.local.get(GATEWAY_STORAGE_KEY);
  const raw = result[GATEWAY_STORAGE_KEY] as StoredGatewayConfig | undefined;
  if (!raw?.token) return null;
  return {
    gatewayPort: raw.gatewayPort || DEFAULT_GATEWAY_PORT,
    token: raw.token,
    clientName: raw.clientName,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function reportPublishJob(
  config: StoredGatewayConfig,
  recordId: string,
  report: {
    status: AdapterStatus;
    stepMessage?: string;
    externalUrl?: string;
    errorMessage?: string;
  },
): Promise<void> {
  try {
    await fetch(`${gatewayBase(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/report`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: report.status,
        stepMessage: report.stepMessage ?? null,
        externalUrl: report.externalUrl ?? null,
        errorMessage: report.errorMessage ?? null,
      }),
    });
  } catch {
    // Desktop app may be closed temporarily.
  }
}

export async function sendGatewayHeartbeat(config: StoredGatewayConfig): Promise<boolean> {
  try {
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/publish/heartbeat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ extensionVersion: EXTENSION_VERSION }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchPendingJobs(config: StoredGatewayConfig): Promise<PendingGatewayJob[] | null> {
  try {
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/publish/pending?waitMs=20000`, {
      headers: { Authorization: `Bearer ${config.token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { jobs?: PendingGatewayJob[] };
    return data.jobs ?? [];
  } catch {
    return null;
  }
}

export async function fetchJobAssetBlobs(
  config: StoredGatewayConfig,
  recordId: string,
  descriptors: PendingGatewayJob["assets"],
): Promise<AdapterAssetBlob[]> {
  const results = await Promise.all(
    descriptors.map(async (desc): Promise<AdapterAssetBlob | null> => {
      // Large videos bypass JS memory and base64 encoding via CDP DOM.setFileInputFiles(localPath).
      if (
        desc.mimeType.startsWith("video/") &&
        desc.localPath &&
        desc.byteSize > CDP_DIRECT_VIDEO_THRESHOLD_BYTES
      ) {
        return {
          assetId: desc.assetId,
          fileName: desc.fileName,
          mimeType: desc.mimeType,
          base64: "",
          localPath: desc.localPath,
        };
      }
      const res = await fetch(
        `${gatewayBase(config.gatewayPort)}/publish/jobs/${encodeURIComponent(recordId)}/assets/${encodeURIComponent(desc.assetId)}`,
        { headers: { Authorization: `Bearer ${config.token}` } },
      );
      if (!res.ok) return null;
      const buffer = await res.arrayBuffer();
      return {
        assetId: desc.assetId,
        fileName: desc.fileName,
        mimeType: desc.mimeType,
        base64: arrayBufferToBase64(buffer),
        localPath: desc.localPath,
      };
    }),
  );
  return results.filter((blob): blob is AdapterAssetBlob => blob !== null);
}
