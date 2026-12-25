import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { pollUntil } from "./driver-contract";

export function defaultChromeBinary(): string {
  if (process.platform === "darwin") {
    return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  }
  if (process.platform === "win32") {
    const dirs = [
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
      process.env.LOCALAPPDATA,
    ].filter(Boolean) as string[];
    const found = dirs
      .map((dir) => path.join(dir, "Google", "Chrome", "Application", "chrome.exe"))
      .find((candidate) => fs.existsSync(candidate));
    return found ?? "chrome.exe";
  }
  return "/usr/bin/google-chrome";
}

export async function fetchCdpVersion(port: number): Promise<{ webSocketDebuggerUrl: string }> {
  const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
    signal: AbortSignal.timeout(2_000),
    redirect: "error",
  });
  if (!res.ok) throw new Error(`Chrome CDP port ${port} unavailable`);
  return (await res.json()) as { webSocketDebuggerUrl: string };
}

export function validateLoopbackWsUrl(rawUrl: string, port: number): URL {
  const endpoint = new URL(rawUrl);
  const isLoopback = ["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname);
  if (endpoint.protocol !== "ws:" || !isLoopback || Number(endpoint.port) !== port) {
    throw new Error("Refusing non-loopback Chrome CDP endpoint");
  }
  return endpoint;
}

export async function ensureChromeProcess(
  chromeBin: string,
  profileDir: string,
  port: number,
): Promise<void> {
  try {
    await fetchCdpVersion(port);
    return;
  } catch {
    fs.mkdirSync(profileDir, { recursive: true });
    let spawnErr: Error | null = null;
    const proc = spawn(
      chromeBin,
      [
        `--user-data-dir=${profileDir}`,
        `--remote-debugging-port=${port}`,
        "--remote-debugging-address=127.0.0.1",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
        "--disable-background-timer-throttling",
        "--window-size=1440,960",
      ],
      { detached: true, stdio: "ignore" },
    );
    proc.on("error", (err) => {
      spawnErr = err;
    });
    proc.unref();

    const ready = await pollUntil<boolean>(
      async () => {
        if (spawnErr) throw new Error(`Failed to launch Chrome: ${spawnErr.message}`);
        try {
          await fetchCdpVersion(port);
          return true;
        } catch {
          return null;
        }
      },
      { timeoutMs: 15_000, intervalMs: 500 },
    );
    if (!ready) throw new Error(`Chrome CDP port ${port} did not become ready`);
  }
}
