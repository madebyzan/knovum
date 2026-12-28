import { DEFAULT_GATEWAY_PORT } from "../gateway/client";
import type {
  BridgeDisconnectReply,
  BridgeMessage,
  BridgePairReply,
  BridgeStatusReply,
} from "../gateway/messages";

const statusPill = document.getElementById("statusPill")!;
const statusText = document.getElementById("statusText")!;
const pairSection = document.getElementById("pairSection")!;
const connectedSection = document.getElementById("connectedSection")!;
const pairForm = document.getElementById("pairForm") as HTMLFormElement;
const portBox = document.getElementById("portBox")!;
const portInput = document.getElementById("portInput") as HTMLInputElement;
const codeInput = document.getElementById("codeInput") as HTMLInputElement;
const clientLabel = document.getElementById("clientLabel")!;
const disconnectBtn = document.getElementById("disconnectBtn")!;
const errorText = document.getElementById("errorText")!;
const copyIdBtn = document.getElementById("copyIdBtn")!;

document.getElementById("extIdValue")!.textContent = chrome.runtime.id;
statusText.textContent = "Checking";

function setError(message?: string): void {
  errorText.textContent = message ?? "";
  errorText.classList.toggle("hidden", !message);
}

function sendBridgeMessage<TReply>(
  message: BridgeMessage,
  onReply: (reply: TReply | undefined) => void,
): void {
  chrome.runtime.sendMessage<BridgeMessage, TReply>(message, (reply) => {
    const runtimeError = chrome.runtime.lastError;
    if (runtimeError) {
      setError(runtimeError.message || "Unable to reach Knovum background service.");
      return;
    }
    onReply(reply);
  });
}

function renderStatus(reply: BridgeStatusReply): void {
  setError();
  const activePort = reply.port || DEFAULT_GATEWAY_PORT;
  portInput.value = String(activePort);
  statusPill.className = "pill";
  if (reply.paired) {
    pairSection.classList.add("hidden");
    connectedSection.classList.remove("hidden");
    statusPill.classList.add(reply.connected ? "ok" : "warn");
    statusText.textContent = reply.connected ? "Connected" : "Waiting";
    clientLabel.textContent = `Paired as ${reply.clientName || "Browser"} on 127.0.0.1:${activePort}.`;
  } else {
    statusText.textContent = "Not paired";
    pairSection.classList.remove("hidden");
    connectedSection.classList.add("hidden");
  }
}

function refresh(): void {
  sendBridgeMessage<BridgeStatusReply>({ type: "knovum-bridge-status" }, (reply) => {
    if (reply) renderStatus(reply);
  });
}

copyIdBtn.addEventListener("click", () => {
  void (async () => {
    try {
      await navigator.clipboard.writeText(chrome.runtime.id);
      setError();
      copyIdBtn.textContent = "Copied";
      setTimeout(() => {
        copyIdBtn.textContent = "Copy";
      }, 1_500);
    } catch {
      setError("Failed to copy Extension ID to clipboard.");
    }
  })();
});

document.getElementById("togglePortBtn")!.addEventListener("click", () => {
  portBox.classList.toggle("hidden");
});

pairForm.addEventListener("submit", (event) => {
  event.preventDefault();
  setError();
  sendBridgeMessage<BridgePairReply>(
    {
      type: "knovum-bridge-pair",
      port: Number(portInput.value) || DEFAULT_GATEWAY_PORT,
      code: codeInput.value,
    },
    (reply) => {
      if (!reply?.ok) {
        setError(reply?.error || "Pairing failed. Check Local Gateway and Extension ID allowlist.");
        return;
      }
      codeInput.value = "";
      refresh();
    },
  );
});

disconnectBtn.addEventListener("click", () => {
  sendBridgeMessage<BridgeDisconnectReply>({ type: "knovum-bridge-disconnect" }, () => refresh());
});

refresh();
