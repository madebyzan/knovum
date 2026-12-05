import fs from "node:fs";
import path from "node:path";

import { enforceFormatOption, isMainModule, loadConfigSection, parseCliArgs, printJson } from "./lib/cli.mjs";
import { extractCommandBlock, inspectCommand } from "./lib/command-scan.mjs";
import { collectRsFiles, toPosix } from "./lib/fs-utils.mjs";
import { maskRustCode } from "./lib/rust-scan.mjs";

export { maskRustCode };

export function runTauriCommandsAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const srcDirRel = options.srcDir ?? "src-tauri/src";
  const srcDir = path.resolve(root, srcDirRel);
  const maxLines = options.maxLines ?? 40;
  const findings = [];

  if (!fs.existsSync(srcDir)) {
    return {
      checkedCommands: 0,
      findings: [
        { file: srcDirRel, severity: "error", rule: "missing-src-dir", message: `not found: ${srcDirRel}` },
      ],
    };
  }

  const files = [];
  collectRsFiles(srcDir, files);
  let checkedCommands = 0;

  for (const file of files) {
    const rel = toPosix(root, file);
    const raw = fs.readFileSync(file, "utf8");
    const masked = maskRustCode(raw);
    const rawLines = raw.split("\n");
    const maskedLines = masked.split("\n");
    for (let i = 0; i < maskedLines.length; i += 1) {
      if (!maskedLines[i].trim().startsWith("#[tauri::command")) continue;
      const block = extractCommandBlock(rawLines, maskedLines, i);
      if (!block) continue;
      checkedCommands += 1;
      inspectCommand(rel, block, maxLines, findings);
    }
  }

  return { checkedCommands, findings };
}

const CLI_OPTIONS = {
  root: { type: "string", default: "." },
  "src-dir": { type: "string" },
  "max-lines": { type: "string" },
  config: { type: "string" },
  strict: { type: "boolean", default: false },
  format: { type: "string", default: "text" },
  help: { type: "boolean", default: false },
};

const HELP_TEXT =
  "Usage: node audit-tauri-commands.mjs [--root <dir>] [--src-dir <dir>] [--max-lines <n>] [--config <file>] [--strict] [--format text|json]";

function resolveMaxLines(values, fileConfig) {
  const maxLinesRaw = values["max-lines"] ?? fileConfig.maxLines ?? 40;
  const maxLines = Number(maxLinesRaw);
  if (!Number.isInteger(maxLines) || maxLines <= 0) {
    console.error(`Invalid --max-lines: ${maxLinesRaw}`);
    process.exit(2);
  }
  return maxLines;
}

function resolveCommandsRequest(values, fileConfig) {
  return {
    ...fileConfig,
    root: values.root,
    srcDir: values["src-dir"] ?? fileConfig.srcDir ?? "src-tauri/src",
    maxLines: resolveMaxLines(values, fileConfig),
  };
}

function reportTauriCommands(result, failingCount) {
  if (result.findings.length > 0) {
    const label = failingCount > 0 ? "failed" : "passed with warnings";
    console.error(`Tauri commands audit ${label} (${result.findings.length} finding(s)):`);
    for (const item of result.findings) {
      console.error(`  - [${item.severity}:${item.rule}] ${item.file}: ${item.message}`);
    }
  } else {
    console.log(`Tauri commands audit passed (${result.checkedCommands} command(s)).`);
  }
}

function main() {
  const values = parseCliArgs(CLI_OPTIONS);
  enforceFormatOption(values, HELP_TEXT);
  const fileConfig = loadConfigSection(values, "tauriCommands", "Failed to load config");
  const result = runTauriCommandsAudit(resolveCommandsRequest(values, fileConfig));
  const strict = values.strict || Boolean(fileConfig.strict);
  const failingCount = result.findings.filter((f) => strict || f.severity === "error").length;
  if (values.format === "json") printJson(result);
  else reportTauriCommands(result, failingCount);
  process.exit(failingCount > 0 ? 1 : 0);
}

if (isMainModule(import.meta.url)) main();
