import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { KNOVUM_DOCS_CONFIG } from "../checks/docs-integrity.mjs";
import { generatedContractOutputs } from "../contracts.mjs";

const SHARED_QUALITY_WORKFLOW = ".github/workflows/quality.yml";
const DESKTOP_RELEASE_WORKFLOW = ".github/workflows/release.yml";

function normalizePath(filePath) {
  return filePath.replaceAll("\\", "/").replace(/^\.\//u, "").replace(/\/+$/u, "");
}

function matchesEntry(filePath, entry) {
  const normalized = normalizePath(entry);
  return filePath === normalized || filePath.startsWith(`${normalized}/`);
}

function matchesAny(filePath, entries) {
  return entries.some((entry) => matchesEntry(filePath, entry));
}

const PYTHON_ENTRIES = [
  "python",
  "scripts/checks",
  "scripts/ci/changed-subsystems.mjs",
  "scripts/contracts.mjs",
  "package.json",
  ".github/actions/setup-uv",
  ".github/actions/setup-node-pnpm",
  SHARED_QUALITY_WORKFLOW,
];

const WEB_ENTRIES = [
  "src",
  "tests",
  "public",
  "index.html",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "vite.config.ts",
  "vitest.config.ts",
  "wdio.conf.ts",
  ".oxlintrc.json",
  ".oxfmtrc.json",
  ".dependency-cruiser.cjs",
  "knip.json",
  "cloudflare",
  "scripts",
  ".github/actions/setup-node-pnpm",
  SHARED_QUALITY_WORKFLOW,
  ...KNOVUM_DOCS_CONFIG.docs,
];

const RUST_ENTRIES = [
  "src-tauri",
  "rust-toolchain.toml",
  "deny.toml",
  "package.json",
  "pnpm-lock.yaml",
  "scripts/desktop",
  "scripts/release",
  "scripts/checks",
  "scripts/ci/changed-subsystems.mjs",
  "scripts/contracts.mjs",
  ".github/actions/setup-rust-build",
  ".github/actions/setup-node-pnpm",
  ".github/actions/setup-uv",
  ".github/actions/run-cargo-deny",
  SHARED_QUALITY_WORKFLOW,
  DESKTOP_RELEASE_WORKFLOW,
  ...generatedContractOutputs,
];

const INFERENCE_ENTRIES = [
  "src-tauri/crates/inference-worker",
  "src-tauri/crates/inference-contracts",
  "src-tauri/crates/inference-runtime",
  "rust-toolchain.toml",
  "deny.toml",
  ".github/actions/setup-rust-build",
  SHARED_QUALITY_WORKFLOW,
];

const LINUX_APPIMAGE_ENTRIES = [
  SHARED_QUALITY_WORKFLOW,
  ".github/workflows/platform-check.yml",
  ".github/actions/setup-rust-build",
  "src-tauri/tauri.conf.json",
  "src-tauri/build.rs",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "scripts/desktop",
  "scripts/release",
  "package.json",
  "pnpm-lock.yaml",
  DESKTOP_RELEASE_WORKFLOW,
];

function matchesWebConfig(filePath) {
  return /^tsconfig[^/]*\.json$/u.test(filePath) || /^README(?:\.[^/]+)?\.md$/u.test(filePath);
}

export function classifyChangedFiles(files) {
  const result = { python: false, web: false, rust: false, inference: false, linux_appimage: false };
  for (const rawPath of files) {
    const filePath = normalizePath(rawPath);
    if (!filePath) continue;
    if (matchesAny(filePath, PYTHON_ENTRIES)) result.python = true;
    if (matchesAny(filePath, WEB_ENTRIES) || matchesWebConfig(filePath)) result.web = true;
    if (matchesAny(filePath, RUST_ENTRIES)) result.rust = true;
    if (matchesAny(filePath, INFERENCE_ENTRIES)) result.inference = true;
    if (matchesAny(filePath, LINUX_APPIMAGE_ENTRIES)) result.linux_appimage = true;
  }
  return result;
}

function readChangedFilesFromGit(repositoryRoot, baseSha, headSha) {
  const forkPoint = execFileSync("git", ["merge-base", baseSha, headSha], {
    cwd: repositoryRoot,
    encoding: "utf8",
  }).trim();
  const diffOutput = execFileSync("git", ["diff", "--name-only", forkPoint, headSha], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
  return diffOutput.split(/\r?\n/u).filter(Boolean);
}

function writeOutputs(result, githubOutputPath) {
  const lines = [
    `python=${result.python}`,
    `web=${result.web}`,
    `rust=${result.rust}`,
    `inference=${result.inference}`,
    `linux_appimage=${result.linux_appimage}`,
  ];
  if (githubOutputPath) {
    appendFileSync(githubOutputPath, `${lines.join("\n")}\n`, "utf8");
  }
  console.log(lines.join("\n"));
}

function runCli() {
  const { values } = parseArgs({
    options: {
      all: { type: "boolean", default: false },
      base: { type: "string" },
      head: { type: "string" },
      "github-output": { type: "string" },
    },
    strict: true,
  });
  const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
  if (values.all) {
    writeOutputs(
      { python: true, web: true, rust: true, inference: true, linux_appimage: true },
      values["github-output"],
    );
    return;
  }
  if (!values.base || !values.head) {
    throw new Error("Provide either --all or both --base and --head");
  }
  const changed = readChangedFilesFromGit(repositoryRoot, values.base, values.head);
  writeOutputs(classifyChangedFiles(changed), values["github-output"]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli();
}
