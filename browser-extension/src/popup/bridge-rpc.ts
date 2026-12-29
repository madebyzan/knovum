import type { BridgeMessage } from "../gateway/messages";

export function sendBridgeMessage<TReply>(message: BridgeMessage): Promise<TReply | undefined> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage<BridgeMessage, TReply>(message, (reply) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message || "Unable to reach Knovum background service."));
        return;
      }
      resolve(reply);
    });
  });
}
