import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const PYTHON_INIT_AST_CHECK = `
import ast, json, pathlib, sys
root = pathlib.Path(sys.argv[1])
violations = []
warnings = []
for p in sorted(root.rglob("__init__.py")):
    if "__pycache__" in p.parts:
        continue
    rel = str(p.relative_to(root).as_posix())
    try:
        tree = ast.parse(p.read_text(encoding="utf-8"))
    except SyntaxError as exc:
        warnings.append(f"{rel}:{exc.lineno}: skipped due to SyntaxError ({exc.msg})")
        continue
    for node in tree.body:
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            continue
        if isinstance(node, ast.ImportFrom) and node.module == "__future__":
            continue
        violations.append({"path": rel, "line": node.lineno})
print(json.dumps({"violations": violations, "warnings": warnings}))
`;

function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

function isCfgTestLine(line) {
  const trimmed = line.trim();
  return trimmed.startsWith("#[cfg(test") || trimmed.startsWith("#[cfg(all(test,");
}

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

function auditRustRoot(root, rustRootRel, forbidRustSibling, findings) {
  const base = path.resolve(root, rustRootRel);
  if (!fs.existsSync(base)) return 0;
  let checked = 0;

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = toPosix(root, full);
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".") || entry.name === "migrations" || entry.name === "target") continue;
        if (forbidRustSibling && fs.existsSync(path.join(dir, `${entry.name}.rs`))) {
          findings.push({
            file: rel,
            rule: "rust-sibling-file-dir",
            message: `sibling "${entry.name}.rs" and "${entry.name}/" directory are forbidden under mod.rs-only policy`,
          });
        }
        if (entry.name !== "tests") {
          const visible = fs.readdirSync(full).filter((name) => !name.startsWith("."));
          if (visible.length === 1 && visible[0] === "mod.rs") {
            findings.push({
              file: rel,
              rule: "rust-single-file-mod-dir",
              message: `single-file mod.rs leaf directory "${rel}" should be flattened to ${entry.name}.rs`,
            });
          }
        }
        walk(full);
      } else if (entry.name.endsWith(".rs")) {
        checked += 1;
        if (rel.includes("/tests/") || rel.endsWith("tests.rs")) continue;
        const lines = fs.readFileSync(full, "utf8").split("\n");
        for (let i = 0; i < lines.length; i += 1) {
          if (!lines[i].trim().startsWith("#[path")) continue;
          const prevOk = i > 0 && isCfgTestLine(lines[i - 1]);
          const nextOk = i + 1 < lines.length && isCfgTestLine(lines[i + 1]);
          if (!prevOk && !nextOk) {
            findings.push({
              file: `${rel}:${i + 1}`,
              rule: "rust-non-test-path-attr",
              message: `non-test #[path] indirection is forbidden (${lines[i].trim()})`,
            });
          }
        }
      }
    }
  }

  walk(base);
  return checked;
}

function findPythonExecutable() {
  for (const bin of process.platform === "win32" ? ["python", "python3"] : ["python3", "python"]) {
    const probe = spawnSync(bin, ["--version"], { encoding: "utf8" });
    if (probe.status === 0) return bin;
  }
  return null;
}

function auditPythonRoot(root, pyRootRel, forbidPythonInitReexport, findings, warnings) {
  const base = path.resolve(root, pyRootRel);
  if (!fs.existsSync(base)) return 0;
  let checked = 0;

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const dirNames = new Set(entries.filter((e) => e.isDirectory() && e.name !== "__pycache__").map((e) => e.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith(".") && entry.name !== "__pycache__") walk(full);
      } else if (entry.name.endsWith(".py")) {
        checked += 1;
        const stem = entry.name.slice(0, -3);
        if (dirNames.has(stem)) {
          findings.push({
            file: toPosix(root, full),
            rule: "python-sibling-file-dir",
            message: `sibling "${entry.name}" and "${stem}/" directory are forbidden`,
          });
        }
      }
    }
  }

  walk(base);
  if (!forbidPythonInitReexport) return checked;

  const pythonBin = findPythonExecutable();
  if (!pythonBin) {
    warnings.push("Python interpreter not found; skipped AST check for __init__.py re-exports.");
    return checked;
  }
  const run = spawnSync(pythonBin, ["-c", PYTHON_INIT_AST_CHECK, base], { encoding: "utf8" });
  if (run.status === 0) {
    const parsed = JSON.parse(run.stdout);
    for (const warning of parsed.warnings ?? []) warnings.push(warning);
    for (const item of parsed.violations ?? []) {
      findings.push({
        file: `${pyRootRel}/${item.path}:${item.line}`,
        rule: "python-init-reexport",
        message: "__init__.py must not re-export symbols or run side-effect code",
      });
    }
  } else {
    warnings.push(`Python AST check failed: ${run.stderr.trim()}`);
  }
  return checked;
}

export function runModuleLayoutAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const lang = options.lang ?? "all";
  const isStrict = options.preset === "strict-modular";
  const forbidRustSibling = options.forbidRustSibling ?? isStrict;
  const forbidPythonInitReexport = options.forbidPythonInitReexport ?? isStrict;
  const rustRoots = options.rustRoots ?? discoverRoots(root, ["src-tauri/src", "src"], "crates");
  const pythonRoots = options.pythonRoots ?? discoverRoots(root, ["python/src", "src"], null);
  const findings = [];
  const warnings = [];
  let checkedFiles = 0;

  if (lang === "rust" || lang === "all") {
    for (const rel of rustRoots) checkedFiles += auditRustRoot(root, rel, forbidRustSibling, findings);
  }
  if (lang === "python" || lang === "all") {
    for (const rel of pythonRoots) checkedFiles += auditPythonRoot(root, rel, forbidPythonInitReexport, findings, warnings);
  }

  return { checkedFiles, findings, warnings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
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
      },
      strict: true,
    }));
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
  if (values.help) {
    console.log(
      "Usage: node audit-module-layout.mjs [--root <dir>] [--config <file>] [--lang rust|python|all] [--rust-roots <csv>] [--python-roots <csv>] [--preset default|strict-modular] [--forbid-rust-sibling] [--forbid-python-init-reexport] [--format text|json]",
    );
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
      fileConfig = parsed.moduleLayout ?? parsed;
    } catch (error) {
      console.error(`Failed to load config: ${error.message}`);
      process.exit(2);
    }
  }

  const lang = values.lang ?? fileConfig.lang ?? "all";
  if (!["rust", "python", "all"].includes(lang)) {
    console.error(`Unsupported --lang: ${lang}`);
    process.exit(2);
  }
  const preset = values.preset ?? fileConfig.preset ?? "default";
  const splitCsv = (raw) => (raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : undefined);
  const result = runModuleLayoutAudit({
    ...fileConfig,
    root: values.root,
    lang,
    rustRoots: splitCsv(values["rust-roots"]) ?? fileConfig.rustRoots,
    pythonRoots: splitCsv(values["python-roots"]) ?? fileConfig.pythonRoots,
    preset,
    forbidRustSibling: values["forbid-rust-sibling"] || fileConfig.forbidRustSibling || preset === "strict-modular",
    forbidPythonInitReexport:
      values["forbid-python-init-reexport"] || fileConfig.forbidPythonInitReexport || preset === "strict-modular",
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
    if (result.findings.length > 0) {
      console.error(`Module layout audit failed with ${result.findings.length} finding(s):`);
      for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
    } else {
      console.log(`Module layout audit passed (${result.checkedFiles} file(s)).`);
    }
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
