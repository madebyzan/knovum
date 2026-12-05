import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { plainFinding } from "./findings.mjs";
import { toPosix } from "./path-format.mjs";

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

function findPythonExecutable() {
  for (const bin of process.platform === "win32" ? ["python", "python3"] : ["python3", "python"]) {
    const probe = spawnSync(bin, ["--version"], { encoding: "utf8" });
    if (probe.status === 0) return bin;
  }
  return null;
}

function checkPythonFileStem(ctx, siblingDirNames, full, entry) {
  ctx.checkedFiles += 1;
  const stem = entry.name.slice(0, -3);
  if (!siblingDirNames.has(stem)) return;
  ctx.findings.push(
    plainFinding(
      toPosix(ctx.root, full),
      "python-sibling-file-dir",
      `sibling "${entry.name}" and "${stem}/" directory are forbidden`,
    ),
  );
}

function walkPython(ctx, dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const siblingDirNames = new Set(
    entries.filter((e) => e.isDirectory() && e.name !== "__pycache__").map((e) => e.name),
  );
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.startsWith(".") && entry.name !== "__pycache__") walkPython(ctx, full);
    } else if (entry.name.endsWith(".py")) {
      checkPythonFileStem(ctx, siblingDirNames, full, entry);
    }
  }
}

function runInitAstCheck(ctx, pythonBin, base, pyRootRel) {
  const run = spawnSync(pythonBin, ["-c", PYTHON_INIT_AST_CHECK, base], { encoding: "utf8" });
  if (run.status !== 0) {
    ctx.warnings.push(`Python AST check failed: ${run.stderr.trim()}`);
    return;
  }
  const parsed = JSON.parse(run.stdout);
  for (const warning of parsed.warnings ?? []) ctx.warnings.push(warning);
  for (const item of parsed.violations ?? []) {
    ctx.findings.push(
      plainFinding(
        `${pyRootRel}/${item.path}:${item.line}`,
        "python-init-reexport",
        "__init__.py must not re-export symbols or run side-effect code",
      ),
    );
  }
}

export function auditPythonRoot(options) {
  const { root, pyRootRel, forbidPythonInitReexport, findings, warnings } = options;
  const base = path.resolve(root, pyRootRel);
  if (!fs.existsSync(base)) return 0;
  const ctx = { root, findings, warnings, checkedFiles: 0 };
  walkPython(ctx, base);
  if (!forbidPythonInitReexport) return ctx.checkedFiles;
  const pythonBin = findPythonExecutable();
  if (!pythonBin) {
    warnings.push("Python interpreter not found; skipped AST check for __init__.py re-exports.");
    return ctx.checkedFiles;
  }
  runInitAstCheck(ctx, pythonBin, base, pyRootRel);
  return ctx.checkedFiles;
}
