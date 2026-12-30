import { pollUntil } from "../drivers/driver-contract";
import {
  type AdapterFailureCategory,
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  type JobProgressReport,
  type PlatformAdapter,
  type PreflightProbe,
  type RunAdapterOptions,
} from "./adapter-contract";
import { highlightButtonExpr } from "./dom-expr";

async function isLoginWall(ctx: AdapterRunContext, adapter: PlatformAdapter, url: string): Promise<boolean> {
  if (adapter.loginCheck.urlPatterns.some((re) => re.test(url))) return true;
  if (!adapter.loginCheck.domExpr) return false;
  return Boolean(
    await ctx.driver.evaluate<boolean>(ctx.tabId, adapter.loginCheck.domExpr).catch(() => false),
  );
}

export async function probeAdapterPreflight(
  ctx: AdapterRunContext,
  adapter: PlatformAdapter,
  timeoutMs = 35_000,
): Promise<PreflightProbe> {
  let lastUrl = "";
  const hit = await pollUntil<PreflightProbe>(
    async () => {
      const tab = await ctx.driver.getTab(ctx.tabId);
      if (!tab) return { state: "selector_changed", url: lastUrl, reason: "Tab was closed" };
      lastUrl = tab.url;
      if (await isLoginWall(ctx, adapter, lastUrl)) {
        return { state: "not_logged_in", url: lastUrl, reason: `${adapter.displayName} requires sign-in` };
      }
      if (adapter.resolveRedirect) {
        const nextUrl = await adapter.resolveRedirect(ctx, lastUrl).catch(() => null);
        if (nextUrl && nextUrl !== lastUrl) {
          return { state: "redirect", url: lastUrl, redirectUrl: nextUrl };
        }
      }
      const ready = await ctx.driver
        .evaluate<boolean>(ctx.tabId, adapter.readyExpr(ctx.job), { userGesture: false })
        .catch(() => false);
      return ready ? { state: "ready", url: lastUrl } : null;
    },
    { timeoutMs, intervalMs: 800 },
  );
  return (
    hit ?? {
      state: "selector_changed",
      url: lastUrl,
      reason: `${adapter.displayName} editor did not become ready within ${Math.round(timeoutMs / 1000)}s`,
    }
  );
}

async function waitUntilLoginClears(
  ctx: AdapterRunContext,
  adapter: PlatformAdapter,
  timeoutMs: number,
): Promise<boolean> {
  const cleared = await pollUntil<boolean>(
    async () => {
      const tab = await ctx.driver.getTab(ctx.tabId);
      if (!tab) return false;
      if (await isLoginWall(ctx, adapter, tab.url)) return null;
      const ready = await ctx.driver
        .evaluate<boolean>(ctx.tabId, adapter.readyExpr(ctx.job), { userGesture: false })
        .catch(() => false);
      const redirect = adapter.resolveRedirect
        ? await adapter.resolveRedirect(ctx, tab.url).catch(() => null)
        : null;
      return ready || redirect ? true : null;
    },
    { timeoutMs, intervalMs: 1_500 },
  );
  return cleared === true;
}

async function awaitMediaUpload(
  ctx: AdapterRunContext,
  doneExpr: string,
  timeoutMs: number,
): Promise<boolean> {
  const done = await pollUntil<boolean>(
    async () => {
      const finished = await ctx.driver
        .evaluate<boolean>(ctx.tabId, doneExpr, { userGesture: false })
        .catch(() => false);
      return finished ? true : null;
    },
    { timeoutMs, intervalMs: 5_000 },
  );
  return done === true;
}

async function waitForUserLogin(
  ctx: AdapterRunContext,
  opts: RunAdapterOptions,
): Promise<PreflightProbe | JobProgressReport> {
  const { adapter, driver, report } = opts;
  await driver.activateTab(ctx.tabId);
  await report({
    status: "waiting_login",
    failureCategory: "not_logged_in",
    stepMessage: `Sign in to ${adapter.displayName}; Knovum will continue automatically once logged in.`,
  });
  const cleared = await waitUntilLoginClears(ctx, adapter, opts.loginTimeoutMs ?? 180_000);
  if (!cleared) {
    return {
      status: "failed",
      failureCategory: "not_logged_in",
      errorMessage: `Timed out waiting for ${adapter.displayName} sign-in`,
      stepMessage: `Sign-in timed out for ${adapter.displayName}.`,
    };
  }
  return probeAdapterPreflight(ctx, adapter, 30_000);
}

async function ensureEditorReady(
  ctx: AdapterRunContext,
  opts: RunAdapterOptions,
): Promise<JobProgressReport | null> {
  const { adapter, driver, report } = opts;
  await report({ status: "preflight", stepMessage: `Checking ${adapter.displayName} session and editor…` });
  let probe = await probeAdapterPreflight(ctx, adapter, opts.readyTimeoutMs ?? 35_000);

  if (probe.state === "not_logged_in") {
    const afterLogin = await waitForUserLogin(ctx, opts);
    if ("status" in afterLogin) return afterLogin;
    probe = afterLogin;
  }

  if (probe.state === "redirect" && probe.redirectUrl) {
    await report({ status: "opening_browser", stepMessage: `Navigating to ${adapter.displayName} editor…` });
    await driver.navigate(ctx.tabId, probe.redirectUrl);
    probe = await probeAdapterPreflight(ctx, adapter, 35_000);
  }

  if (probe.state === "ready") return null;
  return {
    status: "failed",
    failureCategory: probe.state === "not_logged_in" ? "not_logged_in" : "selector_changed",
    errorMessage: probe.reason ?? `${adapter.displayName} editor selector not found`,
    stepMessage: probe.reason ?? `${adapter.displayName} page layout may have changed.`,
  };
}

async function executeFillStages(
  ctx: AdapterRunContext,
  opts: RunAdapterOptions,
): Promise<FieldDiagnostic[]> {
  const { adapter, driver, report } = opts;
  const diagnostics: FieldDiagnostic[] = [];
  if (adapter.uploadInitialMedia) {
    await report({ status: "uploading_assets", stepMessage: `Uploading media to ${adapter.displayName}…` });
    diagnostics.push(...(await adapter.uploadInitialMedia(ctx)));
  }
  await report({ status: "filling_content", stepMessage: `Filling ${adapter.displayName} fields…` });
  diagnostics.push(...(await adapter.fillFields(ctx)));

  const doneExpr =
    typeof adapter.uploadDoneExpr === "function" ? adapter.uploadDoneExpr(ctx.job) : adapter.uploadDoneExpr;
  if (doneExpr) {
    await report({ status: "awaiting_upload", stepMessage: `Waiting for ${adapter.displayName} upload…` });
    const uploaded = await awaitMediaUpload(ctx, doneExpr, opts.uploadTimeoutMs ?? 60 * 60 * 1000);
    if (!uploaded) {
      diagnostics.push(fieldMismatch("upload", "upload complete", "timed out waiting for upload"));
    } else if (adapter.afterUpload) {
      const extra = adapter.needsFocusForAfterUpload
        ? await driver.withFocus(ctx.tabId, () => adapter.afterUpload!(ctx))
        : await adapter.afterUpload(ctx);
      diagnostics.push(...extra);
    }
  }
  return diagnostics;
}

function classifyFailureCategory(problems: readonly FieldDiagnostic[]): AdapterFailureCategory | undefined {
  if (problems.length === 0) return undefined;
  if (problems.some((p) => p.field === "upload" || p.field === "images")) {
    return "upload_failed";
  }
  if (problems.every((p) => p.status === "missing")) {
    return "selector_changed";
  }
  return "editor_rejected";
}

function summarizeRunResult(
  displayName: string,
  diagnostics: FieldDiagnostic[],
  screenshotBase64: string | null,
): JobProgressReport {
  const problems = diagnostics.filter((d) => d.status === "missing" || d.status === "mismatch");
  const verified = diagnostics.filter((d) => d.status === "verified").length;
  const status = problems.length === 0 && verified > 0 ? "ready_to_publish" : "partial_filled";
  const failureCategory = classifyFailureCategory(problems);
  const stepMessage =
    status === "ready_to_publish"
      ? `${displayName}: verified ${verified} field(s) — review and click Publish.`
      : `${displayName}: ${problems.map((p) => `${p.field}(${p.status})`).join(", ")} need review.`;
  return {
    status,
    ...(failureCategory ? { failureCategory } : {}),
    diagnostics,
    screenshotBase64,
    stepMessage,
  };
}

async function notifyDraftReady(
  opts: RunAdapterOptions,
  tabId: string,
  finalReport: JobProgressReport,
): Promise<void> {
  const filled = finalReport.status === "ready_to_publish" || finalReport.status === "partial_filled";
  if (!opts.onDraftReady || !filled) return;
  try {
    const currentTab = await opts.driver.getTab(tabId).catch(() => null);
    await opts.onDraftReady(tabId, currentTab?.url ?? "", finalReport);
  } catch {
    // Never overwrite a successfully filled draft with a failure status.
  }
}

export async function runPublishAdapter(opts: RunAdapterOptions): Promise<JobProgressReport> {
  const { driver, adapter, job, report } = opts;
  await report({ status: "opening_browser", stepMessage: `Opening ${adapter.displayName}…` });
  let tabId: string | null = null;
  try {
    tabId = await driver.createTab(adapter.composeUrl(job), { active: true });
    const ctx: AdapterRunContext = { driver, tabId, job, readAssetBase64: opts.readAssetBase64, report };
    const preflightFailure = await ensureEditorReady(ctx, opts);
    if (preflightFailure) {
      await report(preflightFailure);
      return preflightFailure;
    }
    const diagnostics = await executeFillStages(ctx, opts);
    await report({ status: "verifying", stepMessage: `Verifying filled fields on ${adapter.displayName}…` });
    await driver.evaluate(tabId, highlightButtonExpr(adapter.publishButtonExpr)).catch(() => undefined);
    const finalReport = summarizeRunResult(
      adapter.displayName,
      diagnostics,
      await driver.captureScreenshot(tabId),
    );
    await report(finalReport);
    await notifyDraftReady(opts, tabId, finalReport);
    return finalReport;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const fail: JobProgressReport = {
      status: "failed",
      failureCategory: "unknown",
      errorMessage: message,
      stepMessage: `${adapter.displayName}: ${message}`,
    };
    await report(fail);
    return fail;
  } finally {
    if (tabId) await driver.detach(tabId).catch(() => undefined);
  }
}
