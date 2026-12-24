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

interface StatusReply {
  paired: boolean;
  connected: boolean;
  port: number;
  clientName?: string;
}

function setError(message?: string): void {
  errorText.textContent = message ?? "";
  errorText.classList.toggle("hidden", !message);
}

function renderStatus(reply: StatusReply): void {
  setError();
  portInput.value = String(reply.port || 47821);
  statusPill.className = "pill";
  if (reply.paired) {
    pairSection.classList.add("hidden");
    connectedSection.classList.remove("hidden");
    statusPill.classList.add(reply.connected ? "ok" : "warn");
    statusText.textContent = reply.connected ? "Connected" : "Waiting";
    clientLabel.textContent = `Paired as ${reply.clientName || "Browser"} on 127.0.0.1:${reply.port || 47821}.`;
  } else {
    statusText.textContent = "Not paired";
    pairSection.classList.remove("hidden");
    connectedSection.classList.add("hidden");
  }
}

function refresh(): void {
  chrome.runtime.sendMessage({ type: "knovum-publish-status" }, (reply: StatusReply | undefined) => {
    if (reply) renderStatus(reply);
  });
}

copyIdBtn.addEventListener("click", () => {
  void (async () => {
    await navigator.clipboard.writeText(chrome.runtime.id);
    copyIdBtn.textContent = "Copied";
    setTimeout(() => {
      copyIdBtn.textContent = "Copy";
    }, 1_500);
  })();
});

document.getElementById("togglePortBtn")!.addEventListener("click", () => {
  portBox.classList.toggle("hidden");
});

pairForm.addEventListener("submit", (event) => {
  event.preventDefault();
  setError();
  chrome.runtime.sendMessage(
    {
      type: "knovum-publish-pair",
      port: Number(portInput.value),
      code: codeInput.value,
    },
    (reply: { ok?: boolean; error?: string } | undefined) => {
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
  chrome.runtime.sendMessage({ type: "knovum-publish-disconnect" }, () => refresh());
});

refresh();
