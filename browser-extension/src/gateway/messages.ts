export interface BridgePairMessage {
  readonly type: "knovum-bridge-pair";
  readonly port: number;
  readonly code: string;
}

export interface BridgeConnectMessage {
  readonly type: "knovum-bridge-connect";
  readonly port?: number;
}

export interface BridgeStatusMessage {
  readonly type: "knovum-bridge-status";
}

export interface BridgeDisconnectMessage {
  readonly type: "knovum-bridge-disconnect";
}

export type BridgeMessage =
  | BridgePairMessage
  | BridgeConnectMessage
  | BridgeStatusMessage
  | BridgeDisconnectMessage;

export type BridgePairReply =
  | { readonly ok: true; readonly clientName?: string }
  | { readonly ok: false; readonly error: string };

export interface BridgeStatusReply {
  readonly paired: boolean;
  readonly connected: boolean;
  readonly port: number;
  readonly desktopReachable?: boolean;
  readonly clientName?: string;
  readonly extensionVersion?: string;
  readonly desktopVersion?: string;
  readonly updateAvailable?: boolean;
  readonly manualReloadRequired?: boolean;
}

export interface BridgeDisconnectReply {
  readonly ok: true;
}

export interface PublishFeedUpdatedMessage {
  readonly type: "knovum-publish-feed-updated";
}

export function isBridgeMessage(value: unknown): value is BridgeMessage {
  if (!value || typeof value !== "object") return false;
  const record = value as { type?: unknown };
  return (
    record.type === "knovum-bridge-pair" ||
    record.type === "knovum-bridge-connect" ||
    record.type === "knovum-bridge-status" ||
    record.type === "knovum-bridge-disconnect"
  );
}

export function isPublishFeedUpdatedMessage(value: unknown): value is PublishFeedUpdatedMessage {
  if (!value || typeof value !== "object") return false;
  return (value as { type?: unknown }).type === "knovum-publish-feed-updated";
}

export function notifyPublishFeedUpdated(): void {
  try {
    chrome.runtime?.sendMessage(
      { type: "knovum-publish-feed-updated" } satisfies PublishFeedUpdatedMessage,
      () => {
        void chrome.runtime.lastError;
      },
    );
  } catch {
    // Popup is not open to receive runtime notifications.
  }
}
