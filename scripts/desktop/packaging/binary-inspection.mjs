import { execFileSync } from "node:child_process";
import { closeSync, openSync, readSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { macosArchitecture } from "./release-policy.mjs";
import { regularFiles } from "./resource-manifest.mjs";

const MACH_O_MAGIC_HEADERS = new Set([
  "cefaedfe",
  "cffaedfe",
  "feedface",
  "feedfacf",
  "cafebabe",
  "bebafeca",
  "cafebabf",
  "bfbafeca",
]);

function compiledFiles(directory, runtimePlatform) {
  return regularFiles(directory, { allowLinks: !runtimePlatform.startsWith("windows-") })
    .filter((name) => {
      const fd = openSync(join(directory, name), "r");
      const header = Buffer.alloc(4);
      try {
        readSync(fd, header, 0, 4, 0);
      } finally {
        closeSync(fd);
      }
      if (runtimePlatform.startsWith("macos-")) return MACH_O_MAGIC_HEADERS.has(header.toString("hex"));
      if (runtimePlatform.startsWith("windows-")) return header.subarray(0, 2).toString() === "MZ";
      return header.toString("hex") === "7f454c46";
    })
    .map((name) => join(directory, name));
}

function verifyCompiledSignature(path, runtimePlatform) {
  if (runtimePlatform.startsWith("macos-")) {
    execFileSync("codesign", ["--verify", "--strict", path]);
  }
}

export function verifyCompiledFiles(directory, runtimePlatform) {
  for (const path of compiledFiles(directory, runtimePlatform))
    verifyCompiledSignature(path, runtimePlatform);
}

export function signCompiledFiles(directory, runtimePlatform, mode = "adhoc") {
  const files = compiledFiles(directory, runtimePlatform);
  let identity = "unsigned";
  if (runtimePlatform.startsWith("macos-")) {
    identity = "-";
    for (const path of files) {
      execFileSync("codesign", ["--force", "--sign", "-", path]);
      verifyCompiledSignature(path, runtimePlatform);
    }
  }
  return { mode, identity, compiledBinaryCount: files.length };
}

// Cross-compiling on Apple Silicon must never ship a host-architecture executable in the other DMG.
export function verifyMacArchitecture(appBundlePath, runtimePlatform) {
  const expected = macosArchitecture(runtimePlatform);
  const executables = [
    join(appBundlePath, "Contents/MacOS", "knovum"),
    join(appBundlePath, "Contents/Resources/resources/agent-runtime/knovum-agent/knovum-agent"),
    join(appBundlePath, "Contents/Resources/resources/inference-runtime/bin/knovum-inference-worker"),
  ];
  for (const executable of executables) {
    const architectures = execFileSync("lipo", ["-archs", executable], { encoding: "utf8" }).trim();
    if (architectures !== expected)
      throw new Error(`${executable} is ${architectures}, expected ${expected} for ${runtimePlatform}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({
    options: {
      directory: { type: "string" },
      target: { type: "string" },
      mode: { type: "string" },
      list: { type: "boolean" },
    },
  });
  if (!values.directory || !["macos-arm64", "macos-x64", "windows-x64", "linux-x64"].includes(values.target))
    throw new Error("Compiled resource inspection requires a directory and supported target");
  const compiledFileReport = values.list
    ? compiledFiles(values.directory, values.target).map((file) =>
        relative(values.directory, file).replaceAll("\\", "/"),
      )
    : signCompiledFiles(values.directory, values.target, values.mode);
  if (!values.list && compiledFileReport.compiledBinaryCount === 0)
    throw new Error("Runtime contains no compiled executable files");
  process.stdout.write(JSON.stringify(compiledFileReport));
}
