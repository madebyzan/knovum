import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const MAX_VUE_NON_BLANK_LINES = 280;

const BANNED_DIRS = new Set([
  "application",
  "domain",
  "infrastructure",
  "services",
  "utils",
  "helpers",
  "composables",
  "common",
  "misc",
  "platform",
  "types",
  "schemas",
]);

const ALLOWED_CORE_DIRS = new Set([
  "src/features/spaces/canvas/core",
  "src/shared/contracts/generated/core",
]);

const BANNED_VUE_SUFFIX = /(?:Card|Box|Widget|Manager|Details|Detail|List|Row|Entry|Record)\.vue$/u;
const KEBAB_TS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:test|d))?\.ts$/u;
const PASCAL_VUE = /^[A-Z][A-Za-z0-9]*\.vue$/u;
const TEST_TS = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*\.test)(?:\.test)?\.ts$/u;
const BANNED_TS_NAME = /(?:^|\/)(?:core-|base-|common-|native-)|-(?:database|service|native)\.ts$|detail/iu;

const LOCAL_STORAGE_ALLOWLIST = new Set([
  "src/app/workspace-session.ts",
  "src/features/spaces/session/workbench-session.ts",
  "src/features/spaces/document-editing/presentation/use-space-tiptap-surface.ts",
  "src/features/spaces/speech/video-dubbing/presentation/VideoTranslationControls.vue",
]);

const HTML_DND_PATTERN = /\bdraggable=["']true["']|:draggable=["']true["']|@drop(?:=|\.)|@dragover\b|\.dataTransfer\b/u;
const CANVAS_FLOAT_PATTERN = /\b(?:material-overlay|shadow-popover|shadow-dialog)\b/u;

function toPosix(root, absPath) {
  return path.relative(root, absPath).split(path.sep).join("/");
}

function maskJsCommentsAndStrings(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") {
        out.push(" ");
        i += 1;
      }
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      out.push(" ", " ");
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        out.push(src[i] === "\n" ? "\n" : " ");
        i += 1;
      }
      if (i < src.length) {
        out.push(" ", " ");
        i += 2;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out.push(quote);
      i += 1;
      while (i < src.length) {
        if (src[i] === "\\" && i + 1 < src.length) {
          out.push(" ", src[i + 1] === "\n" ? "\n" : " ");
          i += 2;
        } else if (src[i] === quote) {
          out.push(quote);
          i += 1;
          break;
        } else {
          out.push(src[i] === "\n" ? "\n" : " ");
          i += 1;
        }
      }
      continue;
    }
    out.push(ch);
    i += 1;
  }
  return out.join("");
}

function getChangedSrcFiles(root) {
  const res = spawnSync("git", ["status", "--porcelain", "--untracked-files=all", "--", "src"], {
    cwd: root,
    encoding: "utf8",
  });
  if (res.status !== 0) return null;
  const files = new Set();
  for (const line of res.stdout.split("\n")) {
    if (!line.trim()) continue;
    const raw = line.slice(3).trim();
    const target = raw.includes(" -> ") ? raw.split(" -> ").pop() : raw;
    if (target) files.add(target.split(path.sep).join("/"));
  }
  return files;
}

function checkTsName(name, rel, dirNames, violations) {
  if (name === "index.ts") violations.push(`${rel}: barrel index.ts files are forbidden`);
  const stem = name.slice(0, -3);
  if (dirNames.has(stem)) violations.push(`${rel}: sibling file and directory sharing stem "${stem}"`);
  if (!KEBAB_TS.test(name)) violations.push(`${rel}: TypeScript filename must be kebab-case`);
  if (BANNED_TS_NAME.test(name)) violations.push(`${rel}: forbidden generic/detail filename pattern`);
  if (name.endsWith("-types.ts") && name !== "object-types.ts") {
    violations.push(`${rel}: forbidden "*-types.ts" filename`);
  }
  if (rel.includes("/schema/") && name.endsWith("-schema.ts")) {
    violations.push(`${rel}: redundant "-schema.ts" suffix inside schema/ directory`);
  }
}

function checkVueName(name, rel, violations) {
  if (!PASCAL_VUE.test(name)) violations.push(`${rel}: Vue SFC filename must be PascalCase`);
  if (BANNED_VUE_SUFFIX.test(name)) violations.push(`${rel}: forbidden generic Vue component suffix`);
}

function checkVueContent(rel, source, maxVueLines, violations) {
  const nonBlank = source.split("\n").filter((line) => line.trim().length > 0).length;
  if (nonBlank > maxVueLines) {
    violations.push(`${rel}: ${nonBlank} non-blank lines (max ${maxVueLines})`);
  }
  for (const [, attrs] of source.matchAll(/<script\b([^>]*)>/gu)) {
    if (!/\bsetup\b/u.test(attrs) || !/\blang=["']ts["']/u.test(attrs)) {
      violations.push(`${rel}: Vue SFC must use <script setup lang="ts">`);
    }
  }
  for (const [, css] of source.matchAll(/<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gu)) {
    if (/@apply\b/u.test(css)) violations.push(`${rel}: @apply inside <style scoped> is forbidden`);
  }
  if (
    rel.startsWith("src/features/spaces/canvas/workbench/presentation/nodes/") &&
    !rel.endsWith("Bar.vue") &&
    CANVAS_FLOAT_PATTERN.test(source)
  ) {
    violations.push(`${rel}: canvas node surfaces must not use floating popover/dialog elevation`);
  }
}

function checkSourceContent(rel, source, maxVueLines, violations) {
  if (rel.endsWith(".vue")) checkVueContent(rel, source, maxVueLines, violations);
  const masked = maskJsCommentsAndStrings(source);
  if (masked.includes("JSON.parse(JSON.stringify(")) {
    violations.push(`${rel}: use structuredClone instead of JSON.parse(JSON.stringify(...))`);
  }
  if (masked.includes("invokeCommand<unknown>")) {
    violations.push(`${rel}: invokeCommand<unknown> is forbidden; specify a concrete response type`);
  }
  if (source.includes("plugin:secrets|") && rel !== "src/foundation/secrets/secret-store.ts") {
    violations.push(`${rel}: plugin:secrets|* calls are confined to src/foundation/secrets/secret-store.ts`);
  }
  if (HTML_DND_PATTERN.test(source)) {
    violations.push(`${rel}: HTML5 Drag-and-Drop is forbidden under Tauri dragDropEnabled; use usePointerDrag`);
  }
  if (/\blocalStorage\b/u.test(masked) && !LOCAL_STORAGE_ALLOWLIST.has(rel)) {
    violations.push(`${rel}: localStorage is confined to approved session persistence files`);
  }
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
      if (entry.name.endsWith(".ts") && !TEST_TS.test(entry.name)) {
        violations.push(`${rel}: test filename must be kebab-case.ts or ComponentName.test.ts`);
      }
    }
  }

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const dirNames = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = toPosix(repoRoot, full);
      if (entry.isDirectory()) {
        if (entry.name === "generated" || entry.name === "locales") continue;
        if (entry.name === "__tests__") {
          walkTests(full);
          continue;
        }
        if (!changedSet) {
          if (BANNED_DIRS.has(entry.name)) violations.push(`${rel}: forbidden catch-all directory "${entry.name}"`);
          if (entry.name === "components" && rel.startsWith("src/features/")) {
            violations.push(`${rel}: forbidden generic "components/" directory inside a feature`);
          }
          if (entry.name === "core" && !ALLOWED_CORE_DIRS.has(rel)) {
            violations.push(`${rel}: unauthorized "core/" directory`);
          }
        }
        walk(full);
        continue;
      }

      const isTs = entry.name.endsWith(".ts");
      const isVue = entry.name.endsWith(".vue");
      if (!isTs && !isVue) continue;
      if (changedSet && !changedSet.has(rel)) continue;

      checkedFiles += 1;
      if (isTs) checkTsName(entry.name, rel, dirNames, violations);
      else checkVueName(entry.name, rel, violations);
      checkSourceContent(rel, fs.readFileSync(full, "utf8"), maxVueLines, violations);
    }
  }

  walk(srcDir);
  return { checkedFiles, violations };
}

export function runFrontendAuditCli() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string" },
        changed: { type: "boolean", default: false },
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
    console.log("Usage: node scripts/checks/frontend-audit.mjs [--root <dir>] [--changed] [--format text|json]");
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }

  const result = runFrontendAudit({
    root: values.root ?? path.resolve(import.meta.dirname, "../.."),
    changedOnly: values.changed,
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.violations.length > 0) {
    console.error(`Frontend audit failed with ${result.violations.length} violation(s):`);
    for (const violation of result.violations) console.error(`  - ${violation}`);
  } else {
    const scope = values.changed ? "changed files" : `${result.checkedFiles} file(s)`;
    console.log(`Frontend audit passed (${scope}, max ${MAX_VUE_NON_BLANK_LINES} Vue lines).`);
  }
  process.exit(result.violations.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) runFrontendAuditCli();
