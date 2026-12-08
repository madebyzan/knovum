import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const BRANCH_GROUP_MATCHERS = [
  { branchPattern: /tokenizers-/u, cratePattern: /^tokenizers$/u },
  { branchPattern: /libloading-/u, cratePattern: /^libloading$/u },
  { branchPattern: /candle-/u, cratePattern: /^candle-/u },
];

export function resolvePinnedCratesForBranch(branchName, manifestText) {
  const matcher = BRANCH_GROUP_MATCHERS.find(({ branchPattern }) => branchPattern.test(branchName));
  if (!matcher) throw new Error(`Unexpected Dependabot branch: ${branchName}`);

  const crates = new Set();
  for (const line of manifestText.split(/\r?\n/u)) {
    const match = /^\s*([A-Za-z0-9_-]+)\s*=\s*(?:"=|\{[^}]*version\s*=\s*"=)/u.exec(line);
    if (match && matcher.cratePattern.test(match[1])) {
      crates.add(match[1]);
    }
  }
  const ordered = [...crates].toSorted();
  if (ordered.length === 0) {
    throw new Error(`No exact-pinned crates matched branch ${branchName}`);
  }
  return ordered;
}

function runCli() {
  const branchName = process.argv[2] ?? process.env.GITHUB_REF_NAME ?? "";
  const repository = fileURLToPath(new URL("../../", import.meta.url));
  const manifestText = readFileSync(join(repository, "src-tauri/crates/inference-worker/Cargo.toml"), "utf8");
  const crates = resolvePinnedCratesForBranch(branchName, manifestText);
  for (const crateName of crates) {
    execFileSync("cargo", ["update", "--manifest-path", "src-tauri/Cargo.toml", "-p", crateName], {
      cwd: repository,
      stdio: "inherit",
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli();
}
