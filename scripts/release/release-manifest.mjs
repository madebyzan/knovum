import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { RUNTIME_PLATFORMS } from "../desktop/cli-options.mjs";
import { readVersion } from "../desktop/packaging/release-policy.mjs";

const PRODUCT_NAME = "Knovum";

export const RELEASE_PLATFORMS = [
  {
    platform: "darwin-aarch64",
    triple: "aarch64-apple-darwin",
    runtimeTarget: RUNTIME_PLATFORMS["aarch64-apple-darwin"],
    archSuffix: "aarch64",
    installerPattern: /_aarch64\.dmg$/i,
    updaterKind: "macos-tar",
  },
  {
    platform: "darwin-x86_64",
    triple: "x86_64-apple-darwin",
    runtimeTarget: RUNTIME_PLATFORMS["x86_64-apple-darwin"],
    archSuffix: "x64",
    installerPattern: /_x64\.dmg$/i,
    updaterKind: "macos-tar",
  },
  {
    platform: "windows-x86_64",
    triple: "x86_64-pc-windows-msvc",
    runtimeTarget: RUNTIME_PLATFORMS["x86_64-pc-windows-msvc"],
    archSuffix: "x64",
    installerPattern: /_x64-setup\.exe$/i,
    updaterKind: "windows-nsis",
  },
];

function collectFiles(directory) {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .toSorted();
}

function findSingleFile(files, predicate, description) {
  const matches = files.filter(predicate);
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one ${description}, found ${matches.length}`);
  }
  return matches[0];
}

function stagePlatformAssets(spec, context) {
  const platformDir = join(context.inputDir, `release-${spec.platform}`);
  const files = collectFiles(platformDir);
  const installer = findSingleFile(
    files,
    (file) => spec.installerPattern.test(basename(file)),
    `${spec.platform} installer`,
  );
  const installerName = basename(installer);
  copyFileSync(installer, join(context.outputDir, installerName));

  if (spec.updaterKind === "macos-tar") {
    const archive = findSingleFile(
      files,
      (file) => file.endsWith(".app.tar.gz"),
      `${spec.platform} updater archive`,
    );
    const sig = findSingleFile(
      files,
      (file) => file.endsWith(".app.tar.gz.sig"),
      `${spec.platform} updater signature`,
    );
    const archiveName = `${PRODUCT_NAME}_${context.version}_${spec.archSuffix}.app.tar.gz`;
    copyFileSync(archive, join(context.outputDir, archiveName));
    copyFileSync(sig, join(context.outputDir, `${archiveName}.sig`));
    return { updaterAsset: archiveName, signature: readFileSync(sig, "utf8").trim() };
  }

  const sig = findSingleFile(
    files,
    (file) => basename(file) === `${installerName}.sig`,
    `${spec.platform} installer signature`,
  );
  copyFileSync(sig, join(context.outputDir, `${installerName}.sig`));
  return { updaterAsset: installerName, signature: readFileSync(sig, "utf8").trim() };
}

function writeChecksums(outputDir) {
  const filenames = readdirSync(outputDir)
    .filter((name) => name !== "SHA256SUMS.txt")
    .toSorted();
  const lines = filenames.map((name) => {
    const digest = createHash("sha256")
      .update(readFileSync(join(outputDir, name)))
      .digest("hex");
    return `${digest}  ${name}`;
  });
  writeFileSync(join(outputDir, "SHA256SUMS.txt"), `${lines.join("\n")}\n`, "utf8");
  return [...filenames, "SHA256SUMS.txt"];
}

function stageBrowserExtensionAsset({ inputDir, outputDir, version }) {
  const extensionDir = join(inputDir, "browser-extension");
  if (!existsSync(extensionDir)) return null;
  const files = collectFiles(extensionDir);
  if (files.length === 0) return null;
  const archive = findSingleFile(files, (file) => file.endsWith(".zip"), "browser extension zip archive");
  const archiveName = `${PRODUCT_NAME}_${version}_chrome-extension.zip`;
  copyFileSync(archive, join(outputDir, archiveName));
  return archiveName;
}

export function stageReleaseAssets({
  root,
  inputDir,
  outputDir,
  repository,
  tag,
  updaterNotes,
  downloadBaseUrl,
  pubDate = new Date().toISOString(),
}) {
  const version = readVersion(root);
  if (tag !== `v${version}`) throw new Error("Tag and package version differ");
  mkdirSync(outputDir, { recursive: true });

  const normalizedBaseUrl = downloadBaseUrl?.trim().replace(/\/+$/u, "") || "";
  const platforms = {};
  for (const spec of RELEASE_PLATFORMS) {
    const { updaterAsset, signature } = stagePlatformAssets(spec, { inputDir, outputDir, version });
    if (!signature) throw new Error(`Empty signature for ${spec.platform}`);
    const url = normalizedBaseUrl
      ? `${normalizedBaseUrl}/${tag}/${encodeURIComponent(updaterAsset)}`
      : `https://github.com/${repository}/releases/download/${tag}/${encodeURIComponent(updaterAsset)}`;
    platforms[spec.platform] = { signature, url };
  }

  const browserExtensionAsset = stageBrowserExtensionAsset({ inputDir, outputDir, version });
  const manifest = { version, notes: updaterNotes.trim(), pub_date: pubDate, platforms };
  writeFileSync(join(outputDir, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const files = writeChecksums(outputDir);
  return { version, manifest, browserExtensionAsset, files };
}

function runCli() {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      output: { type: "string" },
      repository: { type: "string" },
      tag: { type: "string" },
      "updater-notes-file": { type: "string" },
      "download-base-url": { type: "string" },
    },
    strict: true,
  });
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const updaterNotes = readFileSync(values["updater-notes-file"], "utf8");
  const result = stageReleaseAssets({
    root,
    inputDir: values.input,
    outputDir: values.output,
    repository: values.repository,
    tag: values.tag,
    updaterNotes,
    downloadBaseUrl: values["download-base-url"],
  });
  console.log(`Staged ${result.files.length} release files for v${result.version}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli();
}
