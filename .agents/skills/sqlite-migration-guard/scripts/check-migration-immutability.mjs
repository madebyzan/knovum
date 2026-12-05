import { spawnSync } from "node:child_process";
import path from "node:path";

import { enforceFormatOption, isMainModule, parseCliArgs, printJson } from "./lib/cli.mjs";
import { splitCsv } from "./lib/csv.mjs";

const DEFAULT_GLOBS = ["migrations/*.sql", ":(glob)**/migrations/*.sql", ":(glob)**/migrations/**/*.sql"];

function runGitDiff(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (res.status !== 0) {
    return { ok: false, error: `git ${args[0]} failed: ${res.stderr.trim()}`, files: [] };
  }
  return {
    ok: true,
    files: res.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  };
}

function addDiffFiles(cwd, changed, args) {
  const res = runGitDiff(cwd, args);
  if (!res.ok) return res.error;
  for (const file of res.files) changed.add(file);
  return null;
}

function collectChangedMigrationPaths(cwd, req) {
  const changed = new Set();
  if (!req.includeWorkingTree) {
    const error = addDiffFiles(cwd, changed, [
      "diff",
      "--name-only",
      "--diff-filter=MDRT",
      req.forkPoint,
      req.head,
      "--",
      ...req.globs,
    ]);
    return { error, changed };
  }
  const worktreeError = addDiffFiles(cwd, changed, [
    "diff",
    "--name-only",
    "--diff-filter=MDRT",
    req.forkPoint,
    "--",
    ...req.globs,
  ]);
  if (worktreeError) return { error: worktreeError, changed };
  const stagedError = addDiffFiles(cwd, changed, [
    "diff",
    "--cached",
    "--name-only",
    "--diff-filter=MDRT",
    req.forkPoint,
    "--",
    ...req.globs,
  ]);
  return { error: stagedError, changed };
}

export function checkMigrationImmutability({
  root = ".",
  base = "main",
  head = "HEAD",
  globs = DEFAULT_GLOBS,
  includeWorkingTree = head === "HEAD",
}) {
  const cwd = path.resolve(root);
  const mergeBase = spawnSync("git", ["merge-base", base, head], { cwd, encoding: "utf8" });
  if (mergeBase.status !== 0) {
    return {
      ok: false,
      errorCode: 2,
      error: `Failed to compute git merge-base(${base}, ${head}): ${mergeBase.stderr.trim() || "ensure full git history is fetched (fetch-depth: 0)"}`,
      changedMigrations: [],
    };
  }

  const forkPoint = mergeBase.stdout.trim();
  const { error, changed } = collectChangedMigrationPaths(cwd, {
    forkPoint,
    head,
    globs,
    includeWorkingTree,
  });
  if (error) return { ok: false, errorCode: 2, error, changedMigrations: [] };

  const changedMigrations = [...changed].toSorted();
  return {
    ok: changedMigrations.length === 0,
    errorCode: changedMigrations.length === 0 ? 0 : 1,
    forkPoint,
    includeWorkingTree,
    changedMigrations,
  };
}

const CLI_OPTIONS = {
  root: { type: "string", default: "." },
  base: { type: "string", default: "main" },
  head: { type: "string", default: "HEAD" },
  glob: { type: "string" },
  "committed-only": { type: "boolean", default: false },
  format: { type: "string", default: "text" },
  help: { type: "boolean", default: false },
};

const HELP_TEXT =
  "Usage: node check-migration-immutability.mjs [--root <dir>] [--base <ref>] [--head <ref>] [--glob <csv>] [--committed-only] [--format text|json]";

function reportImmutability(result) {
  if (result.errorCode === 2) {
    console.error(result.error);
  } else if (!result.ok) {
    console.error(
      "Shipped migrations were modified, deleted, or renamed (add the next numbered migration instead):",
    );
    for (const file of result.changedMigrations) console.error(`  - ${file}`);
  } else {
    console.log(`Migration immutability check passed (fork point ${result.forkPoint.slice(0, 12)}).`);
  }
}

function main() {
  const values = parseCliArgs(CLI_OPTIONS);
  enforceFormatOption(values, HELP_TEXT);
  const result = checkMigrationImmutability({
    root: values.root,
    base: values.base,
    head: values.head,
    globs: splitCsv(values.glob) ?? DEFAULT_GLOBS,
    includeWorkingTree: !values["committed-only"] && values.head === "HEAD",
  });
  if (values.format === "json") printJson(result);
  else reportImmutability(result);
  process.exit(result.errorCode);
}

if (isMainModule(import.meta.url)) main();
