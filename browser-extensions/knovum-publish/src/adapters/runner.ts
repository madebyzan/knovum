import type {
  AdapterFillOutcome,
  AdapterProgressReporter,
  AdapterRunJob,
  PlatformDomAdapter,
} from "./adapter-contract";
import { hydratePayloadInlineAssets } from "./dom-media";
import { copyFallbackToClipboard, queryFirst, sleep } from "./dom-primitives";
import { getPlatformDomAdapter } from "./registry";

const BANNER_ID = "knovum-publish-assistant-banner";

function showStatusBanner(doc: Document, message: string, tone: "info" | "success" | "warn"): void {
  const existing = doc.getElementById(BANNER_ID);
  const banner = existing ?? doc.createElement("div");
  banner.id = BANNER_ID;
  const dotColor = tone === "success" ? "#22C55E" : tone === "warn" ? "#F59E0B" : "#60A5FA";
  banner.style.cssText = [
    "position:fixed",
    "top:16px",
    "right:16px",
    "z-index:2147483647",
    "display:flex",
    "align-items:center",
    "gap:8px",
    "background:rgba(24,25,28,0.88)",
    "backdrop-filter:blur(16px)",
    "-webkit-backdrop-filter:blur(16px)",
    "border:1px solid rgba(255,255,255,0.12)",
    "color:#F5F5F7",
    "padding:8px 12px",
    "border-radius:999px",
    "font:500 12.5px/1.35 -apple-system,BlinkMacSystemFont,PingFang SC,Segoe UI,sans-serif",
    "box-shadow:0 10px 30px rgba(0,0,0,0.24)",
    "max-width:380px",
    "transition:opacity 180ms ease",
  ].join(";");
  banner.textContent = "";
  const dot = doc.createElement("span");
  dot.style.cssText = `width:7px;height:7px;border-radius:999px;flex-shrink:0;background:${dotColor};`;
  const text = doc.createElement("span");
  text.textContent = `Knovum · ${message}`;
  const close = doc.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.style.cssText =
    "border:0;background:transparent;color:rgba(245,245,247,0.65);cursor:pointer;font-size:15px;line-height:1;padding:0 2px;margin-left:2px;";
  close.addEventListener("click", () => banner.remove(), { once: true });
  banner.append(dot, text, close);
  if (!existing && doc.body) doc.body.appendChild(banner);
  if (tone !== "info") {
    setTimeout(() => banner.remove(), 7_000);
  }
}

function isLoginRequired(adapter: PlatformDomAdapter, doc: Document, url: string): boolean {
  return (
    adapter.loginUrlHints.some((hint) => url.includes(hint)) ||
    Boolean(queryFirst(doc, adapter.loginSelectors))
  );
}

async function waitForLoginClear(
  adapter: PlatformDomAdapter,
  doc: Document,
  deadline: number,
): Promise<boolean> {
  if (!isLoginRequired(adapter, doc, doc.location?.href ?? "")) return true;
  if (Date.now() >= deadline) return false;
  await sleep(1_000);
  return waitForLoginClear(adapter, doc, deadline);
}

async function handleLoginGate(
  adapter: PlatformDomAdapter,
  job: AdapterRunJob,
  doc: Document,
  report: AdapterProgressReporter,
): Promise<AdapterFillOutcome | null> {
  if (!isLoginRequired(adapter, doc, doc.location?.href ?? "")) return null;
  const waitMsg = `Please sign in to ${adapter.displayName}; Knovum will auto-fill once the editor loads.`;
  showStatusBanner(doc, waitMsg, "warn");
  await report("waiting_login", waitMsg);

  // In Chrome extension mode, background.ts tracks cross-navigation login completion and re-injects cleanly.
  if (typeof globalThis !== "undefined" && globalThis.__knovumExtensionManagedLogin) {
    return {
      status: "fallback_copied",
      filledFields: [],
      missingFields: ["login"],
      stepMessage: "Waiting for platform login…",
    };
  }

  const signedIn = await waitForLoginClear(adapter, doc, Date.now() + 180_000);
  if (signedIn) return null;

  await copyFallbackToClipboard(job.payload.bodyHtml, job.payload.plainText);
  const timeoutMsg = "Sign-in timed out. Formatted content copied to clipboard.";
  showStatusBanner(doc, timeoutMsg, "warn");
  await report("fallback_copied", timeoutMsg);
  return { status: "fallback_copied", filledFields: [], missingFields: ["login"], stepMessage: timeoutMsg };
}

async function maybeNavigateToEditor(
  adapter: PlatformDomAdapter,
  doc: Document,
  job: AdapterRunJob,
  report: AdapterProgressReporter,
): Promise<AdapterFillOutcome | null> {
  const currentUrl = doc.location?.href ?? "";
  const nextUrl = adapter.resolveNextNavigationUrl?.(doc, currentUrl, job) ?? null;
  if (!nextUrl || nextUrl === currentUrl) return null;
  showStatusBanner(doc, "Opening editor…", "info");
  await report("opening_browser", "Navigating to platform editor…");
  doc.location.href = nextUrl;
  return {
    status: "ready_to_publish",
    filledFields: [],
    missingFields: [],
    stepMessage: "Navigating to platform editor…",
  };
}

export async function runPublishAdapter(
  job: AdapterRunJob,
  report: AdapterProgressReporter = () => undefined,
  doc: Document = document,
): Promise<AdapterFillOutcome> {
  const adapter = getPlatformDomAdapter(job.platformId);
  if (!adapter) {
    const message = `No DOM adapter registered for ${job.platformId}`;
    await report("failed", message);
    return { status: "failed", filledFields: [], missingFields: [], stepMessage: message };
  }

  const redirected = await maybeNavigateToEditor(adapter, doc, job, report);
  if (redirected) return redirected;

  const loginBlocked = await handleLoginGate(adapter, job, doc, report);
  if (loginBlocked) return loginBlocked;

  showStatusBanner(doc, `Filling ${adapter.displayName}…`, "info");
  const hydratedPayload = hydratePayloadInlineAssets(job.payload, job.assets);
  const outcome = await adapter.fill(doc, hydratedPayload, job.assets, report);
  if (outcome.status === "fallback_copied" || outcome.missingFields.length > 0) {
    await copyFallbackToClipboard(hydratedPayload.bodyHtml, hydratedPayload.plainText);
  }
  showStatusBanner(doc, outcome.stepMessage, outcome.status === "ready_to_publish" ? "success" : "warn");
  await report(outcome.status, outcome.stepMessage);
  return outcome;
}

declare global {
  var knovumRunPublishAdapter:
    | ((job: AdapterRunJob, report?: AdapterProgressReporter) => Promise<AdapterFillOutcome>)
    | undefined;
}

if (typeof globalThis !== "undefined") {
  globalThis.knovumRunPublishAdapter = (job, report) => runPublishAdapter(job, report, document);
}
