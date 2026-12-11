import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_REPOSITORY = fileURLToPath(new URL("../../", import.meta.url));

export function readMacosDeploymentTarget(repository) {
  const config = JSON.parse(readFileSync(join(repository, "src-tauri/tauri.conf.json"), "utf8"));
  const target = config.bundle?.macOS?.minimumSystemVersion;
  if (typeof target !== "string" || !target.trim()) {
    throw new Error("bundle.macOS.minimumSystemVersion is required");
  }
  return target.trim();
}

export function readRustToolchainChannel(repository) {
  const content = readFileSync(join(repository, "rust-toolchain.toml"), "utf8");
  const match = /^\s*channel\s*=\s*"([^"]+)"/mu.exec(content);
  const channel = match?.[1]?.trim();
  if (!channel) {
    throw new Error("rust-toolchain.toml must declare a toolchain channel");
  }
  return channel;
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
  const toolchain =
    env.RUSTUP_TOOLCHAIN?.trim() || readRustToolchainChannel(options?.repository ?? DEFAULT_REPOSITORY);
  const base = { ...env, RUSTUP_TOOLCHAIN: toolchain, UV_PYTHON_PREFERENCE: "only-managed" };
  if (options?.targetTriple === "x86_64-apple-darwin" && hostPlatform === "darwin" && hostArch === "arm64") {
    return { ...base, UV_PYTHON: "cpython-3.11-macos-x86_64-none" };
  }
  return base;
}
