import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export function checkMigrationImmutability({ root = ".", base = "main", head = "HEAD", globs = ["**/migrations/*.sql"] }) {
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
  const diff = spawnSync("git", ["diff", "--name-only", "--diff-filter=MDR", forkPoint, head, "--", ...globs], {
    cwd,
    encoding: "utf8",
  });
  if (diff.status !== 0) {
    return {
      ok: false,
      errorCode: 2,
      error: `git diff failed: ${diff.stderr.trim()}`,
      changedMigrations: [],
    };
  }

  const changedMigrations = diff.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    ok: changedMigrations.length === 0,
    errorCode: changedMigrations.length === 0 ? 0 : 1,
    forkPoint,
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
        glob: { type: "string", default: "**/migrations/*.sql" },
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
    console.log("Usage: node check-migration-immutability.mjs [--root <dir>] [--base <ref>] [--head <ref>] [--glob <csv>] [--format text|json]");
    process.exit(0);
  }

  const globs = values.glob.split(",").map((s) => s.trim()).filter(Boolean);
  const result = checkMigrationImmutability({
    root: values.root,
    base: values.base,
    head: values.head,
    globs,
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
