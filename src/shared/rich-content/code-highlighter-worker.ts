/* oxlint-disable unicorn/require-post-message-target-origin -- DedicatedWorkerGlobalScope.postMessage has no targetOrigin parameter. */
import { tokenizeCodeLines, tokenizeCodeSpans } from "./code-highlighter-engine";

interface HighlightRequest {
  id: number;
  mode?: "lines" | "spans";
  code: string;
  language: string;
  theme: "light" | "dark";
}

async function handleHighlight({ id, mode = "lines", code, language, theme }: HighlightRequest) {
  try {
    if (mode === "spans") {
      const spans = await tokenizeCodeSpans(code, language, theme);
      globalThis.postMessage({ id, spans });
      return;
    }
    const lines = await tokenizeCodeLines(code, language, theme);
    globalThis.postMessage({ id, lines });
  } catch {
    globalThis.postMessage(mode === "spans" ? { id, spans: undefined } : { id, lines: undefined });
  }
}

globalThis.addEventListener("message", (event: MessageEvent<HighlightRequest>) => {
  void handleHighlight(event.data);
});
