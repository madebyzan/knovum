import fs from "node:fs";
import path from "node:path";

import { enforceFormatOption, isMainModule, loadConfigSection, parseCliArgs, printJson } from "./lib/cli.mjs";
import { splitCsv } from "./lib/csv.mjs";
import { auditPythonRoot } from "./lib/python-tree.mjs";
import { auditRustRoot } from "./lib/rust-tree.mjs";

function discoverRoots(root, candidates, containerDir) {
  const out = [];
  for (const rel of candidates) {
    if (fs.existsSync(path.join(root, rel))) out.push(rel);
  }
  if (containerDir && fs.existsSync(path.join(root, containerDir))) {
    for (const entry of fs.readdirSync(path.join(root, containerDir), { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const candidate = `${containerDir}/${entry.name}/src`;
      if (fs.existsSync(path.join(root, candidate))) out.push(candidate);
    }
  }
  return out;
}

function resolveLayoutOptions(options) {
  const root = path.resolve(options.root ?? ".");
  const isStrict = options.preset === "strict-modular";
  return {
    root,
    lang: options.lang ?? "all",
    forbidRustSibling: options.forbidRustSibling ?? isStrict,
    forbidPythonInitReexport: options.forbidPythonInitReexport ?? isStrict,
    rustRoots: options.rustRoots ?? discoverRoots(root, ["src-tauri/src", "src"], "crates"),
    pythonRoots: options.pythonRoots ?? discoverRoots(root, ["python/src", "src"], null),
  };
}

export function runModuleLayoutAudit(options) {
  const cfg = resolveLayoutOptions(options);
  const findings = [];
  const warnings = [];
  let checkedFiles = 0;

  if (cfg.lang === "rust" || cfg.lang === "all") {
    for (const rel of cfg.rustRoots)
      checkedFiles += auditRustRoot(cfg.root, rel, cfg.forbidRustSibling, findings);
  }
  if (cfg.lang === "python" || cfg.lang === "all") {
    for (const rel of cfg.pythonRoots) {
      checkedFiles += auditPythonRoot({
        root: cfg.root,
        pyRootRel: rel,
        forbidPythonInitReexport: cfg.forbidPythonInitReexport,
        findings,
        warnings,
      });
    }
  }
  return { checkedFiles, findings, warnings };
}

const CLI_OPTIONS = {
  root: { type: "string", default: "." },
  config: { type: "string" },
  lang: { type: "string" },
  "rust-roots": { type: "string" },
  "python-roots": { type: "string" },
  preset: { type: "string" },
  "forbid-rust-sibling": { type: "boolean", default: false },
  "forbid-python-init-reexport": { type: "boolean", default: false },
  format: { type: "string", default: "text" },
  help: { type: "boolean", default: false },
};

const HELP_TEXT =
  "Usage: node audit-module-layout.mjs [--root <dir>] [--config <file>] [--lang rust|python|all] [--rust-roots <csv>] [--python-roots <csv>] [--preset default|strict-modular] [--forbid-rust-sibling] [--forbid-python-init-reexport] [--format text|json]";

function resolveLang(values, fileConfig) {
  const lang = values.lang ?? fileConfig.lang ?? "all";
  if (!["rust", "python", "all"].includes(lang)) {
    console.error(`Unsupported --lang: ${lang}`);
    process.exit(2);
  }
  return lang;
}

function resolveLayoutRequest(values, fileConfig) {
  const preset = values.preset ?? fileConfig.preset ?? "default";
  const isStrict = preset === "strict-modular";
  return {
    ...fileConfig,
    root: values.root,
    lang: resolveLang(values, fileConfig),
    preset,
    rustRoots: splitCsv(values["rust-roots"]) ?? fileConfig.rustRoots,
    pythonRoots: splitCsv(values["python-roots"]) ?? fileConfig.pythonRoots,
    forbidRustSibling: values["forbid-rust-sibling"] || fileConfig.forbidRustSibling || isStrict,
    forbidPythonInitReexport:
      values["forbid-python-init-reexport"] || fileConfig.forbidPythonInitReexport || isStrict,
  };
}

function reportModuleLayout(result) {
  for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
  if (result.findings.length > 0) {
    console.error(`Module layout audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`Module layout audit passed (${result.checkedFiles} file(s)).`);
  }
}

function main() {
  const values = parseCliArgs(CLI_OPTIONS);
  enforceFormatOption(values, HELP_TEXT);
  const fileConfig = loadConfigSection(values, "moduleLayout", "Failed to load config");
  const result = runModuleLayoutAudit(resolveLayoutRequest(values, fileConfig));
  if (values.format === "json") printJson(result);
  else reportModuleLayout(result);
  process.exit(result.findings.length > 0 ? 1 : 0);
}

if (isMainModule(import.meta.url)) main();
