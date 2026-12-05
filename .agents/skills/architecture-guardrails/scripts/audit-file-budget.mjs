import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_LINE_LIMITS = {
  ".vue": 280,
  ".ts": 250,
  ".tsx": 250,
  ".js": 250,
  ".mjs": 250,
  ".rs": 350,
  ".py": 350,
};

const DEFAULT_IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "target",
  "gen",
  "generated",
  "migrations",
  "__tests__",
  "tests",
  "__pycache__",
  ".venv",
]);

function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

function isTestFile(rel) {
  return (
    rel.includes("/__tests__/") ||
    rel.includes("/tests/") ||
    /(?:\.test|\.spec)\.[A-Za-z0-9]+$/u.test(rel) ||
    rel.endsWith("_tests.rs") ||
    rel.endsWith("tests.rs") ||
    rel.endsWith("_test.py") ||
    path.basename(rel).startsWith("test_")
  );
}

function countNonBlankLines(content) {
  return content.split("\n").filter((line) => line.trim().length > 0).length;
}

function discoverTargets(root, defaultMaxDepth) {
  const found = [];
  const addIfExists = (rel) => {
    if (fs.existsSync(path.join(root, rel))) found.push({ path: rel, maxDepth: defaultMaxDepth });
  };

  addIfExists("src");
  addIfExists("src-tauri/src");
  addIfExists("python/src");

  for (const container of ["packages", "apps", "crates"]) {
    const abs = path.join(root, container);
    if (!fs.existsSync(abs)) continue;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      addIfExists(`${container}/${entry.name}/src`);
    }
  }
  return found;
}

function checkCssTokenRules(root, cssTokenRules, findings) {
  for (const rule of cssTokenRules ?? []) {
    const full = path.resolve(root, rule.file);
    if (!fs.existsSync(full)) continue;
    const source = fs.readFileSync(full, "utf8");
    const allowed = new RegExp(rule.allowedPattern, "u");
    for (const match of source.matchAll(/(--[\w-]+)\s*:/gu)) {
      const token = match[1];
      if (!allowed.test(token)) {
        findings.push({
          file: rule.file,
          rule: "css-token-namespace",
          message: `CSS custom property "${token}" violates namespace ${rule.allowedPattern}`,
        });
      }
    }
  }
}

export function runFileBudgetAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const limits = { ...DEFAULT_LINE_LIMITS, ...(options.lineLimits ?? {}) };
  const ignoreDirs = new Set([...DEFAULT_IGNORE_DIRS, ...(options.ignoreDirs ?? [])]);
  const excludeFiles = new Set(options.excludeFiles ?? []);
  const targets = options.targets?.length ? options.targets : discoverTargets(root, options.maxDepth ?? null);
  const findings = [];
  let checkedFiles = 0;

  function scanTarget(target) {
    const baseDir = path.resolve(root, target.path);
    if (!fs.existsSync(baseDir)) return;

    function walk(dir, depth) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (ignoreDirs.has(entry.name) || entry.name.startsWith(".")) continue;
          walk(full, depth + 1);
          continue;
        }
        const rel = toPosix(root, full);
        if (excludeFiles.has(rel) || isTestFile(rel)) continue;
        const ext = path.extname(entry.name);
        const maxLines = target.lineLimits?.[ext] ?? limits[ext];
        if (!maxLines) continue;

        checkedFiles += 1;
        if (typeof target.maxDepth === "number" && depth > target.maxDepth) {
          findings.push({
            file: rel,
            rule: "max-nesting-depth",
            message: `nesting depth ${depth} exceeds max ${target.maxDepth}`,
          });
        }
        const nonBlank = countNonBlankLines(fs.readFileSync(full, "utf8"));
        if (nonBlank > maxLines) {
          findings.push({
            file: rel,
            rule: "max-file-lines",
            message: `${nonBlank} non-blank lines (max ${maxLines})`,
          });
        }
      }
    }

    walk(baseDir, 0);
  }

  for (const target of targets) {
    scanTarget(typeof target === "string" ? { path: target, maxDepth: options.maxDepth ?? null } : target);
  }
  checkCssTokenRules(root, options.cssTokenRules, findings);

  return { checkedFiles, findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        config: { type: "string" },
        targets: { type: "string" },
        "max-depth": { type: "string" },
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
    console.log("Usage: node audit-file-budget.mjs [--root <dir>] [--config <file>] [--targets <csv>] [--max-depth <n>] [--format text|json]");
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }

  let fileConfig = {};
  if (values.config) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.resolve(values.root, values.config), "utf8"));
      fileConfig = parsed.fileBudget ?? parsed;
    } catch (error) {
      console.error(`Failed to load config: ${error.message}`);
      process.exit(2);
    }
  }

  const maxDepth = values["max-depth"] ? Number(values["max-depth"]) : null;
  if (values["max-depth"] && !Number.isInteger(maxDepth)) {
    console.error(`Invalid --max-depth: ${values["max-depth"]}`);
    process.exit(2);
  }
  const cliTargets = values.targets
    ? values.targets
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((p) => ({ path: p, maxDepth }))
    : null;

  const result = runFileBudgetAudit({
    ...fileConfig,
    root: values.root,
    maxDepth,
    targets: cliTargets ?? fileConfig.targets,
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`File budget audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`File budget audit passed (${result.checkedFiles} file(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
