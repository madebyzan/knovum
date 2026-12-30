import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { checkDesignTokens, loadDesignTokenIndex } from "./frontend/design-tokens.mjs";
import {
  checkDirectoryName,
  checkTestName,
  checkTypeOnlyModelFile,
  checkTypeScriptName,
  checkVueName,
} from "./frontend/module-naming.mjs";
import { checkSourcePatterns, checkVueSfcSyntax } from "./frontend/source-patterns.mjs";
import { countNonBlankLines, DEFAULT_LINE_LIMITS } from "./line-budget.mjs";

const IGNORE_DIRS = new Set(["generated", "locales", "node_modules", "dist", ".git"]);

function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

function getChangedSrcFiles(root) {
  const gitStatus = spawnSync(
    "git",
    ["status", "--porcelain", "--untracked-files=all", "--", "src", "browser-extension/src"],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  if (gitStatus.status !== 0) return null;
  const changedFiles = new Set();
  for (const line of gitStatus.stdout.split("\n")) {
    if (!line.trim()) continue;
    const rawPath = line.slice(3).trim();
    const targetPath = rawPath.includes(" -> ") ? rawPath.split(" -> ").pop() : rawPath;
    if (targetPath) changedFiles.add(targetPath.split(path.sep).join("/"));
  }
  return changedFiles;
}

function collectAncestorDirs(files) {
  if (!files) return null;
  const dirs = new Set();
  for (const rel of files) {
    let dir = path.posix.dirname(rel);
    while (dir && dir !== "." && (dir.startsWith("src/") || dir.startsWith("browser-extension/src/"))) {
      dirs.add(dir);
      dir = path.posix.dirname(dir);
    }
  }
  return dirs;
}

function checkLineBudget(rel, source, limit, violations) {
  const nonBlank = countNonBlankLines(source);
  if (nonBlank > limit) {
    violations.push(`${rel}: ${nonBlank} non-blank lines (max ${limit})`);
  }
}

function walkTests(ctx, dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTests(ctx, full);
      continue;
    }
    const rel = toPosix(ctx.root, full);
    if (ctx.changedFiles && !ctx.changedFiles.has(rel)) continue;
    checkTestName(entry.name, rel, ctx.violations);
    if (/\.tsx?$/u.test(entry.name)) {
      checkLineBudget(rel, fs.readFileSync(full, "utf8"), ctx.maxTsLines, ctx.violations);
    }
  }
}

function auditFile(ctx, siblingDirNames, full, entry) {
  const isTs = /\.tsx?$/u.test(entry.name);
  const isVue = entry.name.endsWith(".vue");
  if (!isTs && !isVue) return;

  const rel = toPosix(ctx.root, full);
  if (ctx.changedFiles && !ctx.changedFiles.has(rel)) return;
  ctx.checkedFiles += 1;

  const source = fs.readFileSync(full, "utf8");
  if (isTs) {
    checkTypeScriptName(entry.name, rel, siblingDirNames, ctx.violations);
    checkTypeOnlyModelFile(entry.name, rel, source, ctx.violations);
    checkLineBudget(rel, source, ctx.maxTsLines, ctx.violations);
  } else {
    checkVueName(entry.name, rel, ctx.violations);
    checkVueSfcSyntax(rel, source, ctx.violations);
    checkLineBudget(rel, source, ctx.maxVueLines, ctx.violations);
  }
  checkSourcePatterns(rel, source, ctx.violations);
  checkDesignTokens(rel, source, ctx.designTokens, ctx.violations);
}

function walkSourceTree(ctx, dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const siblingDirNames = new Set(entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (!entry.isDirectory()) {
      auditFile(ctx, siblingDirNames, full, entry);
      continue;
    }
    if (IGNORE_DIRS.has(entry.name)) continue;
    if (entry.name === "__tests__") {
      walkTests(ctx, full);
      continue;
    }
    const relDir = toPosix(ctx.root, full);
    if (!ctx.changedDirs || ctx.changedDirs.has(relDir))
      checkDirectoryName(entry.name, relDir, ctx.violations);
    walkSourceTree(ctx, full);
  }
}

function walkNamingTests(ctx, dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkNamingTests(ctx, full);
      continue;
    }
    const rel = toPosix(ctx.root, full);
    if (!ctx.changedFiles || ctx.changedFiles.has(rel)) checkTestName(entry.name, rel, ctx.violations);
  }
}

function auditNamingFile(ctx, siblingDirNames, full, entry) {
  const isTs = /\.tsx?$/u.test(entry.name);
  const isVue = entry.name.endsWith(".vue");
  if (!isTs && !isVue) return;
  const rel = toPosix(ctx.root, full);
  if (ctx.changedFiles && !ctx.changedFiles.has(rel)) return;
  ctx.checkedFiles += 1;
  if (isTs) {
    checkTypeScriptName(entry.name, rel, siblingDirNames, ctx.violations);
    checkTypeOnlyModelFile(entry.name, rel, fs.readFileSync(full, "utf8"), ctx.violations);
  } else {
    checkVueName(entry.name, rel, ctx.violations);
  }
}

function walkNamingOnlyTree(ctx, dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const siblingDirNames = new Set(entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (!entry.isDirectory()) {
      auditNamingFile(ctx, siblingDirNames, full, entry);
      continue;
    }
    if (IGNORE_DIRS.has(entry.name)) continue;
    if (entry.name === "__tests__") {
      walkNamingTests(ctx, full);
      continue;
    }
    const relDir = toPosix(ctx.root, full);
    if (!ctx.changedDirs || ctx.changedDirs.has(relDir))
      checkDirectoryName(entry.name, relDir, ctx.violations);
    walkNamingOnlyTree(ctx, full);
  }
}

export function runFrontendAudit({
  root = path.resolve(import.meta.dirname, "../.."),
  maxVueLines = DEFAULT_LINE_LIMITS[".vue"],
  maxTsLines = DEFAULT_LINE_LIMITS[".ts"],
  changedOnly = false,
} = {}) {
  const repoRoot = path.resolve(root);
  const srcDir = path.join(repoRoot, "src");
  if (!fs.existsSync(srcDir)) {
    return { checkedFiles: 0, violations: ["src: source directory not found"] };
  }
  const changedFiles = changedOnly ? getChangedSrcFiles(repoRoot) : null;
  const ctx = {
    root: repoRoot,
    maxVueLines,
    maxTsLines,
    changedFiles,
    changedDirs: collectAncestorDirs(changedFiles),
    designTokens: loadDesignTokenIndex(repoRoot),
    checkedFiles: 0,
    violations: [],
  };
  walkSourceTree(ctx, srcDir);
  const extensionSrcDir = path.join(repoRoot, "browser-extension/src");
  if (fs.existsSync(extensionSrcDir)) {
    walkNamingOnlyTree(ctx, extensionSrcDir);
  }
  return { checkedFiles: ctx.checkedFiles, violations: ctx.violations };
}

function parseCliOptions() {
  try {
    return parseArgs({
      options: {
        root: { type: "string" },
        changed: { type: "boolean", default: false },
        format: { type: "string", default: "text" },
        help: { type: "boolean", default: false },
      },
      strict: true,
    }).values;
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
}

function reportAudit(auditReport, { format, changed }) {
  if (format === "json") {
    console.log(JSON.stringify(auditReport, null, 2));
    return;
  }
  if (auditReport.violations.length > 0) {
    console.error(`Frontend audit failed with ${auditReport.violations.length} violation(s):`);
    for (const violation of auditReport.violations) console.error(`  - ${violation}`);
    return;
  }
  const scope = changed ? "changed files" : `${auditReport.checkedFiles} file(s)`;
  console.log(
    `Frontend audit passed (${scope}, max ${DEFAULT_LINE_LIMITS[".vue"]} Vue / ${DEFAULT_LINE_LIMITS[".ts"]} TS lines).`,
  );
}

function runCli() {
  const values = parseCliOptions();
  if (values.help) {
    console.log(
      "Usage: node scripts/checks/frontend-audit.mjs [--root <dir>] [--changed] [--format text|json]",
    );
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }
  const auditReport = runFrontendAudit({
    root: values.root ?? path.resolve(import.meta.dirname, "../.."),
    changedOnly: values.changed,
  });
  reportAudit(auditReport, { format: values.format, changed: values.changed });
  process.exit(auditReport.violations.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) runCli();
