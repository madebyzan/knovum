import { execFileSync } from "node:child_process";
import { lstatSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";

import { verifyPackagedResources } from "./stage-runtime.mjs";

const WINDOWS_PLATFORM = "windows-x64";
// A floor rather than an exact pin: the CI runner image owns this binary and GitHub bumps it
// without notice, so equality turns an image update into a release failure that only surfaces
// after the whole release compile. Extraction content is still asserted below, so a 7-Zip whose
// output differs fails there instead of passing silently.
const MINIMUM_SEVEN_ZIP_VERSION = "26.03";
const DEFAULT_SEVEN_ZIP_PATH = String.raw`C:\Program Files\7-Zip\7z.exe`;
const MAX_EXTRACTED_ENTRIES = 200_000;

export function verifyWindowsApplicationPackage(packagePath, context) {
  if (context.runtimePlatform !== WINDOWS_PLATFORM) {
    throw new Error(`Windows runtime package verification does not support ${context.runtimePlatform}`);
  }
  const packageFile = resolve(packagePath);
  requireRegularFile(packageFile, "Windows package");
  const staging = mkdtempSync(join(tmpdir(), "knovum-windows-package-"));
  try {
    extractPackage(packageFile, staging, context.sevenZipPath ?? DEFAULT_SEVEN_ZIP_PATH);
    return verifyExtractedPackage(staging, context);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

function verifyExtractedPackage(extractionRoot, context) {
  const resourcesDirectory = locateApplicationResources(extractionRoot, context.runtimePlatform);
  verifyPackagedResources(resourcesDirectory, resolve(context.repository), context);
  return resourcesDirectory;
}

function locateApplicationResources(extractionRoot, runtimePlatform = WINDOWS_PLATFORM) {
  if (runtimePlatform !== WINDOWS_PLATFORM)
    throw new Error(`Unsupported packaged runtime target: ${runtimePlatform}`);
  const manifests = findFiles(extractionRoot, (name) => name === "agent-manifest.json");
  if (manifests.length !== 1) throw new Error("Windows package must contain exactly one Agent manifest");
  const parts = relative(resolve(extractionRoot), manifests[0]).split(sep);
  if (!hasPathSuffix(parts, ["resources", "agent-runtime", "knovum-agent", "agent-manifest.json"]))
    throw new Error("Windows Agent is outside its application resource directory");
  return dirname(dirname(dirname(manifests[0])));
}

function hasPathSuffix(parts, suffix) {
  return (
    parts.length >= suffix.length && suffix.every((part, index) => part === parts.at(index - suffix.length))
  );
}

function extractPackage(packageFile, staging, sevenZip) {
  const extension = extname(packageFile).toLowerCase();
  if (extension === ".msi") return extractMsi(packageFile, staging);
  if (extension !== ".exe") throw new Error(`Unsupported Windows package type: ${extension || "none"}`);
  verifySevenZip(sevenZip);
  extractArchive(sevenZip, packageFile, staging);
}

function extractMsi(packageFile, staging) {
  const systemRoot = process.env.SystemRoot;
  if (!systemRoot) throw new Error("SystemRoot is required to locate Windows Installer");
  const installer = join(systemRoot, "System32", "msiexec.exe");
  requireRegularFile(installer, "Windows Installer executable");
  execFileSync(installer, ["/a", packageFile, "/qn", "/norestart", `TARGETDIR=${resolve(staging)}`], {
    stdio: "ignore",
    windowsHide: true,
  });
}

function verifySevenZip(executable) {
  requireRegularFile(executable, "7-Zip executable");
  const output = execFileSync(executable, ["i"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024,
    windowsHide: true,
  });
  const detected = sevenZipBannerVersion(output);
  if (!detected || !isAtLeastVersion(detected, MINIMUM_SEVEN_ZIP_VERSION)) {
    throw new Error(
      `Windows package verification requires 7-Zip ${MINIMUM_SEVEN_ZIP_VERSION} or newer, found ${
        detected ?? "no version banner"
      }`,
    );
  }
}

export function sevenZipBannerVersion(output) {
  return /\b7-Zip\b\s*(?:\(\w+\)\s*)?(\d+(?:\.\d+)*)/u.exec(output)?.[1];
}

export function isAtLeastVersion(version, floor) {
  const actual = version.split(".").map(Number);
  const required = floor.split(".").map(Number);
  for (let index = 0; index < Math.max(actual.length, required.length); index += 1) {
    const difference = (actual[index] ?? 0) - (required[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return true;
}

function extractArchive(executable, archive, destination) {
  execFileSync(executable, ["x", "-y", `-o${destination}`, archive], {
    stdio: "ignore",
    windowsHide: true,
  });
}

function findFiles(root, matches) {
  const matchingFiles = [];
  let entries = 0;
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      entries += 1;
      if (entries > MAX_EXTRACTED_ENTRIES)
        throw new Error("Windows package extraction exceeds the entry limit");
      const path = join(directory, entry.name);
      if (entry.isSymbolicLink())
        throw new Error(`Windows package extraction contains a link: ${entry.name}`);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && matches(basename(path))) matchingFiles.push(path);
    }
  };
  visit(resolve(root));
  return matchingFiles;
}

function requireRegularFile(path, label) {
  if (!lstatSync(path).isFile()) throw new Error(`${label} is not a regular file`);
}
