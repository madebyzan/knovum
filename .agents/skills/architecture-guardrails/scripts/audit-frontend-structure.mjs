import fs from "node:fs";
import path from "node:path";

import { enforceFormatOption, isMainModule, loadConfigSection, parseCliArgs, printJson } from "./lib/cli.mjs";
import { checkDirName } from "./lib/dir-checks.mjs";
import { severityFinding } from "./lib/findings.mjs";
import { countNonBlankLines } from "./lib/line-budget.mjs";
import { checkTestFilename, checkTsName, checkVueName } from "./lib/name-checks.mjs";
import { toPosix } from "./lib/path-format.mjs";
import { buildRules } from "./lib/structure-rules.mjs";
import { applyCustomRules, checkJsonDeepClone, checkVueContent } from "./lib/vue-checks.mjs";

function walkTests(ctx, dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTests(ctx, full);
      continue;
    }
    const rel = toPosix(ctx.root, full);
    if (ctx.changedFiles && !ctx.changedFiles.has(rel)) continue;
    checkTestFilename(entry.name, rel, ctx.rules, ctx.findings);
  }
}

function checkVueLineBudget(rel, source, maxVueLines, findings) {
  const nonBlank = countNonBlankLines(source);
  if (nonBlank > maxVueLines) {
    findings.push(
      severityFinding("error", rel, "max-file-lines", `${nonBlank} non-blank lines (max ${maxVueLines})`),
    );
  }
}

function auditFile(ctx, dirNames, full, entry) {
  const isTs = /\.tsx?$/u.test(entry.name);
  const isVue = entry.name.endsWith(".vue");
  if (!isTs && !isVue) return;
  const rel = toPosix(ctx.root, full);
  if (ctx.changedFiles && !ctx.changedFiles.has(rel)) return;
  ctx.checkedFiles += 1;
  if (isTs) {
    checkTsName({
      name: entry.name,
      rel,
      srcRel: ctx.srcRel,
      dirNames,
      rules: ctx.rules,
      findings: ctx.findings,
    });
  }
  if (isVue) checkVueName(entry.name, rel, ctx.rules, ctx.findings);
  const source = fs.readFileSync(full, "utf8");
  if (isVue) {
    checkVueContent(rel, source, ctx.rules, ctx.findings);
    if (ctx.maxVueLines !== null) checkVueLineBudget(rel, source, ctx.maxVueLines, ctx.findings);
  }
  checkJsonDeepClone(rel, source, ctx.rules, ctx.findings);
  applyCustomRules(rel, source, ctx.rules, ctx.findings);
}

function auditDir(ctx, full, entry) {
  const { rules } = ctx;
  if (rules.ignoreDirs.has(entry.name)) return;
  if (entry.name === "__tests__") {
    walkTests(ctx, full);
    return;
  }
  if (!ctx.changedFiles) checkDirName(ctx, entry.name, toPosix(ctx.root, full));
  walk(ctx, full);
}

function walk(ctx, dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const dirNames = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) auditDir(ctx, full, entry);
    else auditFile(ctx, dirNames, full, entry);
  }
}

export function runFrontendStructureAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const srcRel = (options.src ?? "src").replace(/\/+$/u, "");
  const ctx = {
    root,
    srcRel,
    rules: buildRules(options),
    findings: [],
    checkedFiles: 0,
    maxVueLines: options.maxVueLines ?? null,
    changedFiles: options.changedFiles ? new Set(options.changedFiles) : null,
  };
  if (!fs.existsSync(path.resolve(root, srcRel))) {
    return {
      checkedFiles: 0,
      findings: [severityFinding("error", srcRel, "missing-src", `source directory not found: ${srcRel}`)],
    };
  }
  walk(ctx, path.resolve(root, srcRel));
  return { checkedFiles: ctx.checkedFiles, findings: ctx.findings };
}

const CLI_OPTIONS = {
  root: { type: "string", default: "." },
  src: { type: "string" },
  config: { type: "string" },
  preset: { type: "string" },
  strict: { type: "boolean", default: false },
  format: { type: "string", default: "text" },
  help: { type: "boolean", default: false },
};

function reportFrontendStructure(result, failingCount) {
  if (result.findings.length > 0) {
    const status = failingCount > 0 ? "failed" : "passed with warnings";
    console.error(`Frontend structure audit ${status} (${result.findings.length} finding(s)):`);
    for (const item of result.findings) {
      console.error(`  - [${item.severity}:${item.rule}] ${item.file}: ${item.message}`);
    }
    return;
  }
  console.log(`Frontend structure audit passed (${result.checkedFiles} file(s)).`);
}

function main() {
  const values = parseCliArgs(CLI_OPTIONS);
  enforceFormatOption(
    values,
    "Usage: node audit-frontend-structure.mjs [--root <dir>] [--src <dir>] [--config <file>] [--preset default|strict-modular] [--strict] [--format text|json]",
  );
  const fileConfig = loadConfigSection(values, "frontendStructure", "Failed to load config");

  let result;
  try {
    result = runFrontendStructureAudit({
      ...fileConfig,
      root: values.root,
      src: values.src ?? fileConfig.src ?? "src",
      preset: values.preset ?? fileConfig.preset ?? "default",
    });
  } catch (error) {
    console.error(`Configuration error: ${error.message}`);
    process.exit(2);
  }

  const failingCount = result.findings.filter((f) => values.strict || f.severity === "error").length;
  if (values.format === "json") printJson(result);
  else reportFrontendStructure(result, failingCount);
  process.exit(failingCount > 0 ? 1 : 0);
}

if (isMainModule(import.meta.url)) main();
