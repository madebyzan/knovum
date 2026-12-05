import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { MAX_VUE_NON_BLANK_LINES, checkSourceContent } from "./frontend-content-rules.mjs";
import {
  checkDirectoryName,
  checkTestFilename,
  checkTsFilename,
  checkVueFilename,
} from "./frontend-naming-rules.mjs";

function toPosix(root, absPath) {
  return path.relative(root, absPath).split(path.sep).join("/");
}

function getChangedSrcFiles(root) {
  const gitStatus = spawnSync("git", ["status", "--porcelain", "--untracked-files=all", "--", "src"], {
    cwd: root,
    encoding: "utf8",
  });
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

function isRelevantSourceFile(name) {
  return name.endsWith(".ts") || name.endsWith(".vue");
}

export function runFrontendAudit({
  root = path.resolve(import.meta.dirname, "../.."),
  maxVueLines = MAX_VUE_NON_BLANK_LINES,
  changedOnly = false,
} = {}) {
  const repoRoot = path.resolve(root);
  const srcDir = path.join(repoRoot, "src");
  const violations = [];
  if (!fs.existsSync(srcDir)) {
    return { checkedFiles: 0, violations: [`src: directory not found under ${repoRoot}`] };
  }

  const changedSet = changedOnly ? getChangedSrcFiles(repoRoot) : null;
  let checkedFiles = 0;

  function walkTests(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkTests(full);
        continue;
      }
      const rel = toPosix(repoRoot, full);
      if (changedSet && !changedSet.has(rel)) continue;
      checkTestFilename(entry.name, rel, violations);
    }
  }

  function auditSourceFile(full, name, rel, siblingDirNames) {
    if (!isRelevantSourceFile(name)) return;
    if (changedSet && !changedSet.has(rel)) return;
    checkedFiles += 1;
    if (name.endsWith(".ts")) checkTsFilename(name, rel, siblingDirNames, violations);
    else checkVueFilename(name, rel, violations);
    checkSourceContent(rel, fs.readFileSync(full, "utf8"), maxVueLines, violations);
  }

  function auditSourceDir(entry, full, rel) {
    if (entry.name === "generated" || entry.name === "locales") return;
    if (entry.name === "__tests__") {
      walkTests(full);
      return;
    }
    if (!changedSet) checkDirectoryName(entry.name, rel, violations);
    walkSourceTree(full);
  }

  function walkSourceTree(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const siblingDirNames = new Set(
      entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name),
    );
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = toPosix(repoRoot, full);
      if (entry.isDirectory()) auditSourceDir(entry, full, rel);
      else auditSourceFile(full, entry.name, rel, siblingDirNames);
    }
  }

  walkSourceTree(srcDir);
  return { checkedFiles, violations };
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
  console.log(`Frontend audit passed (${scope}, max ${MAX_VUE_NON_BLANK_LINES} Vue lines).`);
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
