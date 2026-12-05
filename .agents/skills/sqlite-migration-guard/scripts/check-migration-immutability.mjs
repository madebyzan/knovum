import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_GLOBS = ["migrations/*.sql", ":(glob)**/migrations/*.sql", ":(glob)**/migrations/**/*.sql"];

function runGitDiff(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (res.status !== 0) {
    return { ok: false, error: `git ${args[0]} failed: ${res.stderr.trim()}`, files: [] };
  }
  const files = res.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return { ok: true, files };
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
  const changed = new Set();

  if (includeWorkingTree) {
    const worktree = runGitDiff(cwd, ["diff", "--name-only", "--diff-filter=MDRT", forkPoint, "--", ...globs]);
    if (!worktree.ok) return { ok: false, errorCode: 2, error: worktree.error, changedMigrations: [] };
    for (const file of worktree.files) changed.add(file);

    const staged = runGitDiff(cwd, ["diff", "--cached", "--name-only", "--diff-filter=MDRT", forkPoint, "--", ...globs]);
    if (!staged.ok) return { ok: false, errorCode: 2, error: staged.error, changedMigrations: [] };
    for (const file of staged.files) changed.add(file);
  } else {
    const committed = runGitDiff(cwd, ["diff", "--name-only", "--diff-filter=MDRT", forkPoint, head, "--", ...globs]);
    if (!committed.ok) return { ok: false, errorCode: 2, error: committed.error, changedMigrations: [] };
    for (const file of committed.files) changed.add(file);
  }

  const changedMigrations = [...changed].sort();
  return {
    ok: changedMigrations.length === 0,
    errorCode: changedMigrations.length === 0 ? 0 : 1,
    forkPoint,
    includeWorkingTree,
    changedMigrations,
  };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        base: { type: "string", default: "main" },
        head: { type: "string", default: "HEAD" },
        glob: { type: "string" },
        "committed-only": { type: "boolean", default: false },
        format: { type: "string", default: "text" },
        help: { type: "boolean", default: false },
      },
      strict: true,
    }));
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
  if (values.help) {
    console.log(
      "Usage: node check-migration-immutability.mjs [--root <dir>] [--base <ref>] [--head <ref>] [--glob <csv>] [--committed-only] [--format text|json]",
    );
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }

  const globs = values.glob ? values.glob.split(",").map((s) => s.trim()).filter(Boolean) : DEFAULT_GLOBS;
  const result = checkMigrationImmutability({
    root: values.root,
    base: values.base,
    head: values.head,
    globs,
    includeWorkingTree: !values["committed-only"] && values.head === "HEAD",
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.errorCode === 2) {
    console.error(result.error);
  } else if (!result.ok) {
    console.error("Shipped migrations were modified, deleted, or renamed (add the next numbered migration instead):");
    for (const file of result.changedMigrations) console.error(`  - ${file}`);
  } else {
    console.log(`Migration immutability check passed (fork point ${result.forkPoint.slice(0, 12)}).`);
  }
  process.exit(result.errorCode);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
