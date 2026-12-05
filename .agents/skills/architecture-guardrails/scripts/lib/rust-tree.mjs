import fs from "node:fs";
import path from "node:path";

import { plainFinding } from "./findings.mjs";
import { toPosix } from "./path-format.mjs";

const SKIPPED_RUST_DIRS = new Set(["migrations", "target"]);

function isCfgTestLine(line) {
  const trimmed = line.trim();
  return trimmed.startsWith("#[cfg(test") || trimmed.startsWith("#[cfg(all(test,");
}

function checkRustPathAttrs(ctx, rel, full) {
  const lines = fs.readFileSync(full, "utf8").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith("#[path")) continue;
    const adjacentToCfgTest =
      (i > 0 && isCfgTestLine(lines[i - 1])) || (i + 1 < lines.length && isCfgTestLine(lines[i + 1]));
    if (adjacentToCfgTest) continue;
    ctx.findings.push(
      plainFinding(
        `${rel}:${i + 1}`,
        "rust-non-test-path-attr",
        `non-test #[path] indirection is forbidden (${trimmed})`,
      ),
    );
  }
}

function checkRustDirShape(ctx, dir, entry, rel) {
  if (ctx.forbidRustSibling && fs.existsSync(path.join(dir, `${entry.name}.rs`))) {
    ctx.findings.push(
      plainFinding(
        rel,
        "rust-sibling-file-dir",
        `sibling "${entry.name}.rs" and "${entry.name}/" directory are forbidden under mod.rs-only policy`,
      ),
    );
  }
  if (entry.name === "tests") return;
  const visible = fs.readdirSync(path.join(dir, entry.name)).filter((name) => !name.startsWith("."));
  if (visible.length === 1 && visible[0] === "mod.rs") {
    ctx.findings.push(
      plainFinding(
        rel,
        "rust-single-file-mod-dir",
        `single-file mod.rs leaf directory "${rel}" should be flattened to ${entry.name}.rs`,
      ),
    );
  }
}

function walkRust(ctx, dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || SKIPPED_RUST_DIRS.has(entry.name)) continue;
      checkRustDirShape(ctx, dir, entry, toPosix(ctx.root, full));
      walkRust(ctx, full);
      continue;
    }
    if (!entry.name.endsWith(".rs")) continue;
    ctx.checkedFiles += 1;
    const rel = toPosix(ctx.root, full);
    if (rel.includes("/tests/") || rel.endsWith("tests.rs")) continue;
    checkRustPathAttrs(ctx, rel, full);
  }
}

export function auditRustRoot(root, rustRootRel, forbidRustSibling, findings) {
  const base = path.resolve(root, rustRootRel);
  if (!fs.existsSync(base)) return 0;
  const ctx = { root, forbidRustSibling, findings, checkedFiles: 0 };
  walkRust(ctx, base);
  return ctx.checkedFiles;
}
