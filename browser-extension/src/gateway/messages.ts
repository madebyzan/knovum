export interface BridgePairMessage {
  readonly type: "knovum-bridge-pair";
  readonly port: number;
  readonly code: string;
}

export interface BridgeStatusMessage {
  readonly type: "knovum-bridge-status";
}

export interface BridgeDisconnectMessage {
  readonly type: "knovum-bridge-disconnect";
}

export type BridgeMessage = BridgePairMessage | BridgeStatusMessage | BridgeDisconnectMessage;

export type BridgePairReply =
  | { readonly ok: true; readonly clientName?: string }
  | { readonly ok: false; readonly error: string };

export interface BridgeStatusReply {
  readonly paired: boolean;
  readonly connected: boolean;
  readonly port: number;
  readonly clientName?: string;
}

export interface BridgeDisconnectReply {
  readonly ok: true;
}

export function isBridgeMessage(value: unknown): value is BridgeMessage {
  if (!value || typeof value !== "object") return false;
  const record = value as { type?: unknown };
  return (
    record.type === "knovum-bridge-pair" ||
    record.type === "knovum-bridge-status" ||
    record.type === "knovum-bridge-disconnect"
  );
}
