import fs from "node:fs";
import path from "node:path";

import { enforceFormatOption, isMainModule, loadConfigSection, parseCliArgs, printJson } from "./lib/cli.mjs";
import { splitCsv } from "./lib/csv.mjs";
import { plainFinding } from "./lib/findings.mjs";
import { toPosix } from "./lib/path-format.mjs";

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
      if (allowed.test(token)) continue;
      findings.push(
        plainFinding(
          rule.file,
          "css-token-namespace",
          `CSS custom property "${token}" violates namespace ${rule.allowedPattern}`,
        ),
      );
    }
  }
}

function buildBudgetContext(root, options) {
  return {
    root,
    limits: { ...DEFAULT_LINE_LIMITS, ...options.lineLimits },
    ignoreDirs: new Set([...DEFAULT_IGNORE_DIRS, ...(options.ignoreDirs ?? [])]),
    excludeFiles: new Set(options.excludeFiles ?? []),
    defaultMaxDepth: options.maxDepth ?? null,
    findings: [],
    checkedFiles: 0,
  };
}

function resolveTargets(root, options, defaultMaxDepth) {
  if (!options.targets?.length) return discoverTargets(root, defaultMaxDepth);
  return options.targets.map((target) =>
    typeof target === "string" ? { path: target, maxDepth: defaultMaxDepth } : target,
  );
}

function checkFileBudget(ctx, target, file) {
  if (ctx.excludeFiles.has(file.rel) || isTestFile(file.rel)) return;
  const maxLines = target.lineLimits?.[file.ext] ?? ctx.limits[file.ext];
  if (!maxLines) return;
  ctx.checkedFiles += 1;
  if (typeof target.maxDepth === "number" && file.depth > target.maxDepth) {
    ctx.findings.push(
      plainFinding(
        file.rel,
        "max-nesting-depth",
        `nesting depth ${file.depth} exceeds max ${target.maxDepth}`,
      ),
    );
  }
  const nonBlank = countNonBlankLines(fs.readFileSync(file.full, "utf8"));
  if (nonBlank > maxLines) {
    ctx.findings.push(
      plainFinding(file.rel, "max-file-lines", `${nonBlank} non-blank lines (max ${maxLines})`),
    );
  }
}

function walkBudget(ctx, target, dir, depth) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const eligible = !ctx.ignoreDirs.has(entry.name) && !entry.name.startsWith(".");
      if (eligible) walkBudget(ctx, target, full, depth + 1);
      continue;
    }
    const rel = toPosix(ctx.root, full);
    checkFileBudget(ctx, target, { full, rel, ext: path.extname(entry.name), depth });
  }
}

function scanTarget(ctx, target) {
  const baseDir = path.resolve(ctx.root, target.path);
  if (!fs.existsSync(baseDir)) return;
  walkBudget(ctx, target, baseDir, 0);
}

export function runFileBudgetAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const ctx = buildBudgetContext(root, options);
  for (const target of resolveTargets(root, options, ctx.defaultMaxDepth)) scanTarget(ctx, target);
  checkCssTokenRules(root, options.cssTokenRules, ctx.findings);
  return { checkedFiles: ctx.checkedFiles, findings: ctx.findings };
}

const CLI_OPTIONS = {
  root: { type: "string", default: "." },
  config: { type: "string" },
  targets: { type: "string" },
  "max-depth": { type: "string" },
  format: { type: "string", default: "text" },
  help: { type: "boolean", default: false },
};

const HELP_TEXT =
  "Usage: node audit-file-budget.mjs [--root <dir>] [--config <file>] [--targets <csv>] [--max-depth <n>] [--format text|json]";

function resolveMaxDepth(raw) {
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) {
    console.error(`Invalid --max-depth: ${raw}`);
    process.exit(2);
  }
  return parsed;
}

function resolveBudgetRequest(values, fileConfig) {
  const maxDepth = resolveMaxDepth(values["max-depth"]);
  const cliTargets = splitCsv(values.targets)?.map((targetPath) => ({ path: targetPath, maxDepth })) ?? null;
  return {
    ...fileConfig,
    root: values.root,
    maxDepth,
    targets: cliTargets ?? fileConfig.targets,
  };
}

function reportFileBudget(result) {
  if (result.findings.length > 0) {
    console.error(`File budget audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`File budget audit passed (${result.checkedFiles} file(s)).`);
  }
}

function main() {
  const values = parseCliArgs(CLI_OPTIONS);
  enforceFormatOption(values, HELP_TEXT);
  const fileConfig = loadConfigSection(values, "fileBudget", "Failed to load config");
  const result = runFileBudgetAudit(resolveBudgetRequest(values, fileConfig));
  if (values.format === "json") printJson(result);
  else reportFileBudget(result);
  process.exit(result.findings.length > 0 ? 1 : 0);
}

if (isMainModule(import.meta.url)) main();
