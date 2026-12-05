import fs from "node:fs";
import path from "node:path";

import { enforceFormatOption, isMainModule, loadConfigSection, parseCliArgs, printJson } from "./lib/cli.mjs";
import { checkCargoToml, checkTauriConfAndCapabilities } from "./lib/conf-checks.mjs";

export function runTauriSecurityAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const tauriDirRel = options.tauriDir ?? "src-tauri";
  const tauriDir = path.resolve(root, tauriDirRel);
  const findings = [];

  if (!fs.existsSync(tauriDir)) {
    findings.push({
      file: tauriDirRel,
      rule: "missing-tauri-dir",
      message: `Tauri directory not found: ${tauriDirRel}`,
    });
    return { findings };
  }

  checkTauriConfAndCapabilities(tauriDir, tauriDirRel, options, findings);
  checkCargoToml(tauriDir, tauriDirRel, options, findings);
  return { findings };
}

const CLI_OPTIONS = {
  root: { type: "string", default: "." },
  "tauri-dir": { type: "string" },
  config: { type: "string" },
  format: { type: "string", default: "text" },
  help: { type: "boolean", default: false },
};

const HELP_TEXT =
  "Usage: node audit-tauri-security.mjs [--root <dir>] [--tauri-dir <dir>] [--config <file>] [--format text|json]";

function resolveSecurityRequest(values, fileConfig) {
  return {
    ...fileConfig,
    root: values.root,
    tauriDir: values["tauri-dir"] ?? fileConfig.tauriDir ?? "src-tauri",
  };
}

function reportTauriSecurity(result) {
  if (result.findings.length > 0) {
    console.error(`Tauri security audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log("Tauri security audit passed.");
  }
}

function main() {
  const values = parseCliArgs(CLI_OPTIONS);
  enforceFormatOption(values, HELP_TEXT);
  const fileConfig = loadConfigSection(values, "tauriSecurity", "Failed to load config");
  let result;
  try {
    result = runTauriSecurityAudit(resolveSecurityRequest(values, fileConfig));
  } catch (error) {
    console.error(`Audit failed: ${error.message}`);
    process.exit(2);
  }
  if (values.format === "json") printJson(result);
  else reportTauriSecurity(result);
  process.exit(result.findings.length > 0 ? 1 : 0);
}

if (isMainModule(import.meta.url)) main();
