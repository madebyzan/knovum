import { readFileSync } from "node:fs";
import { join } from "node:path";

export function readMacosDeploymentTarget(repository) {
  const config = JSON.parse(readFileSync(join(repository, "src-tauri/tauri.conf.json"), "utf8"));
  const target = config.bundle?.macOS?.minimumSystemVersion;
  if (typeof target !== "string" || !target.trim()) {
    throw new Error("bundle.macOS.minimumSystemVersion is required");
  }
  return target.trim();
}

export function cargoEnvironment(repository, env = process.env, platform = process.platform) {
  if (platform !== "darwin") return env;
  const deploymentTarget = env.MACOSX_DEPLOYMENT_TARGET?.trim() || readMacosDeploymentTarget(repository);
  return { ...env, MACOSX_DEPLOYMENT_TARGET: deploymentTarget };
}

export function uvEnvironment(
  options,
  env = process.env,
  hostPlatform = process.platform,
  hostArch = process.arch,
) {
  const base = { ...env, UV_PYTHON_PREFERENCE: "only-managed" };
  if (
    options?.targetTriple === "x86_64-apple-darwin" &&
    hostPlatform === "darwin" &&
    hostArch === "arm64"
  ) {
    return { ...base, UV_PYTHON: "cpython-3.11-macos-x86_64-none" };
  }
  return base;
}
