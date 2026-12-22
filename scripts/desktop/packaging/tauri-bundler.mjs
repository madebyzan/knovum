import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

import { lockedRunnerArguments } from "../cli-options.mjs";
import { verifyMacArchitecture } from "./binary-inspection.mjs";
import {
  platformSigningConfiguration,
  readVersion,
  updaterConfiguration,
  validateReleaseArguments,
} from "./release-policy.mjs";
import { copyTree } from "./resource-manifest.mjs";
import { stageRuntimeResources, verifyPackagedResources } from "./stage-runtime.mjs";
import { verifyWindowsApplicationPackage } from "./windows-installer-verify.mjs";

function readJson(repository, relativePath) {
  return JSON.parse(readFileSync(join(repository, relativePath), "utf8"));
}

function productionConfiguration(repository, options) {
  if (!options.production) return {};
  validateReleaseArguments(options.args);
  readVersion(repository);
  const release = readJson(repository, "src-tauri/tauri.release.conf.json");
  return {
    ...release,
    bundle: { ...release.bundle, ...platformSigningConfiguration(options.runtimePlatform) },
    plugins: { ...release.plugins, updater: updaterConfiguration(process.env) },
  };
}

function resourceConfiguration(configuration, options) {
  const paths = {
    "resources/agent-plugins/": "resources/agent-plugins/",
    "resources/sample-space/": "resources/sample-space/",
    "resources/inference-runtime/": "resources/inference-runtime/",
    [`resources/bundled-runtime/${options.runtimePlatform}/`]: `resources/bundled-runtime/${options.runtimePlatform}/`,
    "resources/bundled-runtime/media-import-manifest.json":
      "resources/bundled-runtime/media-import-manifest.json",
  };
  if (options.runtimePlatform.startsWith("macos-")) {
    configuration.bundle = {
      ...configuration.bundle,
      macOS: {
        ...configuration.bundle?.macOS,
        ...(!options.production ? { signingIdentity: "-" } : {}),
        files: {
          "Resources/resources/agent-runtime/knovum-agent": "resources/agent-runtime/knovum-agent",
        },
      },
    };
  } else {
    paths["resources/agent-runtime/knovum-agent/"] = "resources/agent-runtime/knovum-agent/";
  }
  configuration.bundle = { ...configuration.bundle, resources: paths };
  return configuration;
}

function copyAdjacentResources(repository, sidecars, options) {
  const destination = join(dirname(sidecars.worker), "resources");
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(join(destination, "bundled-runtime"), { recursive: true });
  for (const relativePath of [
    "agent-plugins",
    "sample-space",
    "inference-runtime",
    "agent-runtime/knovum-agent",
    `bundled-runtime/${options.runtimePlatform}`,
  ]) {
    copyTree(join(repository, "src-tauri/resources", relativePath), join(destination, relativePath));
  }
  copyFileSync(
    join(repository, "src-tauri/resources/bundled-runtime/media-import-manifest.json"),
    join(destination, "bundled-runtime/media-import-manifest.json"),
  );
}

export function buildPackagingConfiguration(repository, options) {
  return resourceConfiguration(productionConfiguration(repository, options), options);
}

export async function bundleDesktop({ repository, options, sidecars, configuration, runTauriCli }) {
  const manifests = stageRuntimeResources(repository, options, sidecars);
  const context = { ...options, ...manifests };
  verifyPackagedResources(join(repository, "src-tauri/resources"), repository, context);
  if (!options.bundle) copyAdjacentResources(repository, sidecars, options);
  await runTauriCli(
    ["build", "--config", JSON.stringify(configuration), ...lockedRunnerArguments(options.args)],
    "pnpm package",
  );
  if (options.bundle) verifyProducedBundles(repository, sidecars, context);
}

function verifyProducedBundles(repository, sidecars, context) {
  const bundleDirectory = join(dirname(sidecars.worker), "bundle");
  if (context.runtimePlatform === "windows-x64") verifyWindowsBundles(repository, bundleDirectory, context);
  else if (context.runtimePlatform === "linux-x64") verifyLinuxBundles(repository, bundleDirectory, context);
  else verifyMacBundle(repository, bundleDirectory, context);
}

function verifyWindowsBundles(repository, bundleDirectory, context) {
  const formats = context.bundles ?? readJson(repository, "src-tauri/tauri.windows.conf.json").bundle.targets;
  for (const format of formats) {
    const extension = { nsis: ".exe", msi: ".msi" }[format];
    if (!extension) throw new Error(`Unsupported Windows package format: ${format}`);
    const packages = readdirSync(join(bundleDirectory, format)).filter((name) => name.endsWith(extension));
    if (!packages.length) throw new Error(`No final ${format} package was produced`);
    for (const name of packages) {
      verifyWindowsApplicationPackage(join(bundleDirectory, format, name), { ...context, repository });
    }
  }
}

function verifyLinuxBundles(repository, bundleDirectory, context) {
  const formats = context.bundles ?? ["appimage"];
  for (const format of formats) {
    if (format !== "appimage") throw new Error(`Unsupported Linux package format: ${format}`);
    const packages = readdirSync(join(bundleDirectory, format)).filter((name) => name.endsWith(".AppImage"));
    if (!packages.length) throw new Error("No final appimage package was produced");
    for (const name of packages) {
      const path = join(bundleDirectory, format, name);
      const fileType = execFileSync("file", ["--brief", path], { encoding: "utf8" });
      if (!fileType.includes("ELF") && !fileType.includes("AppImage"))
        throw new Error(`${name} is not an ELF AppImage: ${fileType.trim()}`);
      if (context.production && !readdirSync(join(bundleDirectory, format)).includes(`${name}.sig`))
        throw new Error(`No updater signature was produced for ${name}`);
    }
  }
}

function verifyMacBundle(repository, bundleDirectory, context) {
  const productName = readJson(repository, "src-tauri/tauri.conf.json").productName;
  const appBundlePath = join(bundleDirectory, "macos", `${productName}.app`);
  verifyPackagedResources(join(appBundlePath, "Contents/Resources/resources"), repository, context);
  execFileSync("codesign", ["--verify", "--deep", "--strict", appBundlePath], { stdio: "inherit" });
  verifyMacArchitecture(appBundlePath, context.runtimePlatform);
}
