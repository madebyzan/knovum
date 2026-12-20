import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 250;
const STABILITY_DELAY_MS = 1_000;
const OUTPUT_LIMIT = 8_192;

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function readWindowSearch(args) {
  try {
    return execFileSync("xdotool", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

export function findKnovumWindow(search = readWindowSearch) {
  for (const args of [
    ["search", "--onlyvisible", "--class", "knovum"],
    ["search", "--onlyvisible", "--name", "^Knovum$"],
  ]) {
    const windowId = search(args).split(/\s+/u)[0];
    if (windowId) return windowId;
  }
  return null;
}

function captureOutput(stream) {
  let output = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    output = `${output}${chunk}`.slice(-OUTPUT_LIMIT);
  });
  return () => output.trim();
}

function terminate(child) {
  if (child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
}

async function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null) return;
  await Promise.race([new Promise((resolve) => child.once("exit", resolve)), delay(timeoutMs)]);
  if (child.exitCode === null) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

function assertSmokePreconditions(appPath) {
  if (!existsSync(appPath)) throw new Error(`AppImage does not exist: ${appPath}`);
  if (!process.env.DISPLAY) throw new Error("DISPLAY must be set for the AppImage smoke test");
}

function assertProcessAlive(child, phase) {
  if (child.exitCode !== null) throw new Error(`AppImage exited ${phase} with code ${child.exitCode}`);
}

function waitForWindow(child, timeoutMs, getSpawnError) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    let timer;
    const finish = (callback, value) => {
      clearInterval(timer);
      callback(value);
    };
    const poll = () => {
      const spawnError = getSpawnError();
      if (spawnError) return finish(reject, spawnError);
      if (child.exitCode !== null)
        return finish(
          reject,
          new Error(`AppImage exited before creating a window with code ${child.exitCode}`),
        );
      const windowId = findKnovumWindow();
      if (windowId) return finish(resolve, windowId);
      if (Date.now() >= deadline)
        return finish(reject, new Error(`No visible Knovum window appeared within ${timeoutMs} ms`));
    };
    timer = setInterval(poll, POLL_INTERVAL_MS);
    poll();
  });
}

export async function runLinuxAppImageSmoke({ appPath, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  assertSmokePreconditions(appPath);

  const child = spawn(appPath, [], {
    detached: true,
    env: { ...process.env, APPIMAGE_EXTRACT_AND_RUN: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stdout = captureOutput(child.stdout);
  const stderr = captureOutput(child.stderr);
  let spawnError;
  child.once("error", (error) => {
    spawnError = error;
  });

  try {
    const windowId = await waitForWindow(child, timeoutMs, () => spawnError);
    await delay(STABILITY_DELAY_MS);
    assertProcessAlive(child, "after creating a window");
    console.log(`Linux AppImage smoke test passed with window ${windowId}`);
  } catch (error) {
    const details = [stdout(), stderr()].filter(Boolean).join("\n");
    if (details) error.message = `${error.message}\n${details}`;
    throw error;
  } finally {
    terminate(child);
    await waitForExit(child, 5_000);
  }
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      app: { type: "string", short: "a" },
      timeout: { type: "string" },
    },
    strict: true,
  });
  const appPath = values.app ?? positionals[0];
  if (!appPath) throw new Error("Usage: linux-appimage-smoke.mjs --app <path> [--timeout <milliseconds>]");
  const timeoutMs = values.timeout ? Number.parseInt(values.timeout, 10) : DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) throw new Error("--timeout must be a positive integer");
  await runLinuxAppImageSmoke({ appPath, timeoutMs });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolvePath(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
